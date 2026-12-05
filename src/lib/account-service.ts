import { randomBytes, randomUUID, createHash } from "node:crypto";
import { pool, transaction } from "./db";
import { AppError } from "./errors";
import {
  DEMO_CONFIG,
  DEMO_DELIVERY_WINDOWS,
  isWindowExpired,
  resolveWindow,
} from "./delivery-config";
import {
  getDeliverySlotStates,
  listCustomerAddresses,
  releaseDeliveryTimeSlots,
} from "./delivery-service";
import {
  calculateMeal,
  currency,
  dateLabel,
  energyEstimate,
  tdee,
  today,
  totals,
} from "./domain";
import { inventoryFailures } from "./inventory";
import { recipePrice } from "./recipe-pricing";
import { adjustServiceCapacity } from "./service-capacity";
import { hashPassword, verifyPassword } from "./password";
import { catalog, createDraft, getOrders } from "./service";
import type {
  AccountOverview,
  CookingGuideEntry,
  CustomerSupportTicket,
  DraftData,
  Meal,
  Order,
  Profile,
  Recipe,
  ReorderAlternative,
  ReorderPreview,
  ReorderPreviewItem,
  Session,
  SupportTicketCategory,
} from "./types";

const RESET_PEPPER = "mealprep-reset-v1";

function hashResetCode(code: string) {
  return createHash("sha256")
    .update(`${RESET_PEPPER}:${code.trim().toUpperCase()}`)
    .digest("hex");
}

export function buildStorageTips(meal: Meal): string[] {
  const fresh = meal.parts.filter((p) => p.inventory_mode !== "PANTRY");
  const pantry = meal.parts.filter((p) => p.inventory_mode === "PANTRY");
  const tips: string[] = [];
  if (fresh.length) {
    tips.push(
      `Nguyên liệu tươi (${fresh
        .slice(0, 4)
        .map((p) => p.name)
        .join(", ")}${fresh.length > 4 ? "…" : ""}): bảo quản ngăn mát 0–4°C ngay khi nhận, nên nấu trong ngày ${dateLabel(meal.deliveryDay || meal.day)} để giữ độ tươi.`,
    );
  }
  if (pantry.length || meal.seasonings?.length) {
    tips.push(
      "Gói gia vị, sốt pha sẵn và nguyên liệu khô: để nơi khô ráo, thoáng mát hoặc ngăn mát nếu đã mở gói.",
    );
  }
  if (!tips.length) {
    tips.push(
      `Bảo quản ngăn mát 0–4°C và chế biến trong ngày dự kiến nấu ${dateLabel(meal.deliveryDay || meal.day)}.`,
    );
  }
  return tips;
}

export function canCustomerCancelOrder(order: Order, nowMs = Date.now()): {
  allowed: boolean;
  reason: string;
} {
  if (order.status === "CANCELLED") {
    return { allowed: false, reason: "Đơn hàng này đã được hủy." };
  }
  const activeLegs = order.deliveries.filter((d) => d.status !== "CANCELLED");
  if (!activeLegs.length) {
    return { allowed: false, reason: "Đơn không còn lượt giao hiệu lực." };
  }
  const currentDay = today();
  for (const leg of activeLegs) {
    if (leg.issued_at || leg.status !== "CONFIRMED") {
      return {
        allowed: false,
        reason:
          "Bếp đã xuất nguyên liệu hoặc đang xử lý lượt giao, không thể tự hủy đơn.",
      };
    }
    const win = resolveWindow(leg.delivery_window, leg.shift);
    if (leg.day < currentDay || isWindowExpired(leg.day, win.id, undefined, nowMs)) {
      return {
        allowed: false,
        reason: `Đã qua giờ chốt đơn (${win.cutoffTime} ngày ${dateLabel(leg.day)}), thao tác hủy đã khóa.`,
      };
    }
  }
  return { allowed: true, reason: "" };
}

export async function getAccountOverview(s: Session): Promise<AccountOverview> {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để xem tài khoản.", 401);
  const [userRes, profileRes, addresses, orders, ticketsRes, kitsRes] =
    await Promise.all([
      pool.query(
        "SELECT id,name,email,role,phone,preferred_lunch_window,preferred_evening_window FROM users WHERE id=$1",
        [s.user.id],
      ),
      pool.query("SELECT data FROM saved_profiles WHERE user_id=$1", [
        s.user.id,
      ]),
      listCustomerAddresses(pool, s.user.id),
      getOrders(s),
      pool.query(
        "SELECT * FROM customer_support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",
        [s.user.id],
      ),
      pool.query(
        `SELECT k.id,k.code,k.order_id,k.delivery_id,k.meal_data,d.day,d.shift,o.created_at AS order_created_at,o.status AS order_status
         FROM kitchen_kits k
         JOIN orders o ON o.id=k.order_id
         JOIN deliveries d ON d.id=k.delivery_id
         WHERE o.user_id=$1 AND o.status!='CANCELLED' AND k.status!='CANCELLED'
         ORDER BY o.created_at DESC, d.day ASC
         LIMIT 120`,
        [s.user.id],
      ),
    ]);

  const user = userRes.rows[0] ?? s.user;
  const savedProfile = (profileRes.rows[0]?.data as Profile | undefined) ?? null;
  const orderDays = orders.flatMap((o) => o.deliveries.map((d) => d.day));
  const slotStates = await getDeliverySlotStates(pool, orderDays);

  const seenGuideKeys = new Set<string>();
  const cookingGuides: CookingGuideEntry[] = [];
  for (const row of kitsRes.rows) {
    const meal = row.meal_data as Meal;
    const dedup = `${row.order_id}:${row.id}`;
    if (seenGuideKeys.has(dedup)) continue;
    seenGuideKeys.add(dedup);
    cookingGuides.push({
      kitId: String(row.id),
      code: String(row.code),
      orderId: String(row.order_id),
      deliveryId: String(row.delivery_id),
      day: String(row.day),
      shift: String(row.shift),
      orderCreatedAt: new Date(row.order_created_at).toISOString(),
      meal: { ...meal, kitCode: String(row.code) },
      storageTips: buildStorageTips(meal),
    });
  }

  return {
    user,
    savedProfile,
    addresses,
    orders,
    cookingGuides,
    supportTickets: ticketsRes.rows.map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      order_id: r.order_id ? String(r.order_id) : null,
      delivery_id: r.delivery_id ? String(r.delivery_id) : null,
      category: r.category as SupportTicketCategory,
      subject: String(r.subject),
      description: String(r.description),
      status: r.status as CustomerSupportTicket["status"],
      kitchen_note: String(r.kitchen_note ?? ""),
      created_at: new Date(r.created_at).toISOString(),
    })),
    slotStates,
  };
}

export async function getKitGuideByCode(
  code: string,
  userId?: string | null,
): Promise<CookingGuideEntry | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  const res = await pool.query(
    `SELECT k.id,k.code,k.order_id,k.delivery_id,k.meal_data,d.day,d.shift,o.created_at AS order_created_at,o.user_id
     FROM kitchen_kits k
     JOIN orders o ON o.id=k.order_id
     JOIN deliveries d ON d.id=k.delivery_id
     WHERE upper(k.code)=$1
     LIMIT 1`,
    [normalized],
  );
  if (!res.rowCount) return null;
  const row = res.rows[0];
  if (userId && row.user_id !== userId) {
    // Package QR labels remain readable by code when scanned directly, without exposing order PII.
  }
  const meal = row.meal_data as Meal;
  return {
    kitId: String(row.id),
    code: String(row.code),
    orderId: String(row.order_id),
    deliveryId: String(row.delivery_id),
    day: String(row.day),
    shift: String(row.shift),
    orderCreatedAt: new Date(row.order_created_at).toISOString(),
    meal: { ...meal, kitCode: String(row.code) },
    storageTips: buildStorageTips(meal),
  };
}

export async function updateAccountBasic(
  s: Session,
  input: {
    name: string;
    phone?: string;
    preferredLunchWindow?: string;
    preferredEveningWindow?: string;
  },
) {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để cập nhật hồ sơ.", 401);
  const lunchValid = DEMO_DELIVERY_WINDOWS.some(
    (w) => w.shift === "LUNCH" && w.id === input.preferredLunchWindow,
  )
    ? input.preferredLunchWindow!
    : null;
  const eveningValid = DEMO_DELIVERY_WINDOWS.some(
    (w) => w.shift === "EVENING" && w.id === input.preferredEveningWindow,
  )
    ? input.preferredEveningWindow!
    : null;
  const phoneClean = input.phone?.trim() ? input.phone.trim() : null;
  const res = await pool.query(
    `UPDATE users
     SET name=$2, phone=$3, preferred_lunch_window=$4, preferred_evening_window=$5
     WHERE id=$1
     RETURNING id,name,email,role,phone,preferred_lunch_window,preferred_evening_window`,
    [s.user.id, input.name.trim(), phoneClean, lunchValid, eveningValid],
  );
  return res.rows[0];
}

export async function updateAccountDietaryProfile(
  s: Session,
  input: {
    sex: "male" | "female" | "other";
    age: number;
    height: number;
    weight: number;
    activity: number;
    goal: "BALANCED" | "MAINTAIN" | "LOSE" | "GAIN" | "HEALTH";
    servings: 1 | 2;
    avoid: string[];
    dislikes: string[];
    diet?: Profile["diet"];
    minutes?: number;
    budget?: number;
  },
) {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để lưu hồ sơ ăn uống.", 401);
  const existing =
    ((
      await pool.query("SELECT data FROM saved_profiles WHERE user_id=$1", [
        s.user.id,
      ])
    ).rows[0]?.data as Profile | undefined) ?? undefined;

  const normalizedGoal: Profile["goal"] =
    input.goal === "GAIN" ? "gain" : input.goal === "LOSE" ? "lose" : "healthy";
  const avoidList = [
    ...new Set(input.avoid.map((x) => x.trim()).filter(Boolean)),
  ].slice(0, 10);
  const dislikesList = [
    ...new Set(input.dislikes.map((x) => x.trim()).filter(Boolean)),
  ].slice(0, 10);
  const prevSurveyAnswers = existing?.survey?.answers ?? {};

  const profileData: Profile = {
    ...(existing?.weeklyPackId ? { weeklyPackId: existing.weeklyPackId } : {}),
    age: input.age,
    sex: input.sex,
    height: input.height,
    weight: input.weight,
    activity: input.activity,
    goal: normalizedGoal,
    servings: input.servings,
    avoid: avoidList,
    dislikes: dislikesList,
    likes: existing?.likes ?? [],
    diet: input.diet ?? existing?.diet ?? "TRADITIONAL",
    cookingSkill: existing?.cookingSkill ?? "BASIC",
    workSchedule: existing?.workSchedule ?? "DAY",
    mealStyles: existing?.mealStyles ?? [],
    cuisines: existing?.cuisines ?? [],
    dishTypes: existing?.dishTypes ?? [],
    minutes: input.minutes ?? existing?.minutes ?? 30,
    budget: input.budget ?? existing?.budget ?? 400000,
    dailyBudget: existing?.dailyBudget,
    save: true,
    slots: [],
    survey: {
      version: 1,
      units: "METRIC",
      resumeStep: "stitch-10",
      answers: {
        ...prevSurveyAnswers,
        flow: "stitch-10",
        sex: input.sex,
        age: String(input.age),
        height: String(input.height),
        weight: String(input.weight),
        activity: String(input.activity),
        goal: input.goal,
        servings: String(input.servings),
        dislikes: dislikesList,
      },
    },
  };
  await pool.query(
    "INSERT INTO saved_profiles(user_id,data) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET data=$2",
    [s.user.id, profileData],
  );
  const baseTdee = tdee(profileData);
  const targetDaily = energyEstimate(profileData);
  return {
    profile: profileData,
    tdee: baseTdee,
    targetDailyKcal: targetDaily,
  };
}

export async function cancelCustomerOrder(s: Session, orderId: string) {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để hủy đơn.", 401);
  return transaction(async (db) => {
    const orderRes = await db.query(
      "SELECT * FROM orders WHERE id=$1 AND user_id=$2 FOR UPDATE",
      [orderId, s.user!.id],
    );
    if (!orderRes.rowCount) {
      throw new AppError("Không tìm thấy đơn hàng của bạn.", 404);
    }
    const order = orderRes.rows[0] as Order;
    const deliveries = (
      await db.query(
        "SELECT * FROM deliveries WHERE order_id=$1 ORDER BY day, delivery_window FOR UPDATE",
        [orderId],
      )
    ).rows as Order["deliveries"];
    const fullOrder: Order = { ...order, deliveries };
    const gate = canCustomerCancelOrder(fullOrder);
    if (!gate.allowed) {
      throw new AppError(gate.reason, 409);
    }
    const activeLegs = deliveries.filter((d) => d.status !== "CANCELLED");
    await db.query(
      "UPDATE deliveries SET status='CANCELLED', cancellation_reason='Khách hàng hủy trước giờ chốt đơn', version=version+1 WHERE order_id=$1 AND status!='CANCELLED'",
      [orderId],
    );
    await db.query(
      "UPDATE kitchen_kits SET status='CANCELLED', version=version+1 WHERE order_id=$1 AND status!='CANCELLED'",
      [orderId],
    );
    await db.query("UPDATE orders SET status='CANCELLED' WHERE id=$1", [orderId]);
    await releaseDeliveryTimeSlots(
      db,
      activeLegs.map((d) => ({
        day: d.day,
        deliveryWindow: resolveWindow(d.delivery_window, d.shift).id,
      })),
    );
    const snapshot = order.snapshot as DraftData;
    const cancelledMeals = snapshot.meals.filter((m) =>
      activeLegs.some((d) =>
        m.deliveryId
          ? m.deliveryId === d.id
          : m.deliveryDay === d.day && m.shift === d.shift,
      ),
    );
    if (cancelledMeals.length) {
      await adjustServiceCapacity(db, cancelledMeals, -1);
      await db.query(
        "UPDATE inventory_allocations SET status='RELEASED' WHERE order_id=$1 AND status='RESERVED'",
        [orderId],
      );
    }
    return { ok: true, status: "CANCELLED" };
  });
}

function recipeIdentity(r: Recipe) {
  return r.data.sourceRecipeId ?? r.id;
}

export async function buildReorderPreview(
  s: Session,
  orderId: string,
): Promise<ReorderPreview> {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để đặt lại đơn.", 401);
  const orders = await getOrders(s);
  const order = orders.find((o) => o.id === orderId);
  if (!order) throw new AppError("Không tìm thấy đơn hàng để đặt lại.", 404);

  const c = await catalog(pool);
  const currentDay = today();
  const openOffers = c.recipes.filter((r) => {
    if (r.data.menuState !== "OPEN") return false;
    const slotDay = r.data.menuSlot?.day;
    if (slotDay && slotDay >= currentDay) return true;
    return r.data.openDays.some((d) => d >= currentDay);
  });

  const stockCheckCache = new Map<string, string[]>();
  async function checkStock(r: Recipe, mealSlot: "LUNCH" | "DINNER", servings: 1 | 2) {
    const slotDay =
      r.data.menuSlot?.day && r.data.menuSlot.day >= currentDay
        ? r.data.menuSlot.day
        : r.data.openDays.find((d) => d >= currentDay) ?? currentDay;
    const key = `${r.id}|${slotDay}|${servings}`;
    if (stockCheckCache.has(key)) return stockCheckCache.get(key)!;
    const computed = calculateMeal(r, c.ingredients, servings, {
      day: slotDay,
      meal: mealSlot,
    });
    const fails = await inventoryFailures(pool, [computed]);
    stockCheckCache.set(key, fails);
    return fails;
  }

  const items: ReorderPreviewItem[] = [];
  let hasUnavailable = false;
  let hasPriceChange = false;
  let estimatedSubtotal = 0;

  for (const oldMeal of order.snapshot.meals) {
    const servings = (oldMeal.servings === 2 ? 2 : 1) as 1 | 2;
    const sameSlotOffers = openOffers.filter(
      (r) =>
        (!r.data.menuSlot?.meal || r.data.menuSlot.meal === oldMeal.meal) &&
        (r.data.menuSlot?.day ?? r.data.openDays.find((d) => d >= currentDay) ?? "") >=
          currentDay,
    );
    const exactMatch =
      openOffers.find((r) => r.id === oldMeal.recipeId) ??
      openOffers.find((r) => recipeIdentity(r) === oldMeal.recipeId) ??
      openOffers.find(
        (r) =>
          r.name.trim().toLocaleLowerCase("vi") ===
          oldMeal.name.trim().toLocaleLowerCase("vi"),
      );

    // Build top 3 alternatives from open offers
    const candidatePool = (sameSlotOffers.length ? sameSlotOffers : openOffers)
      .filter((r) => r.id !== exactMatch?.id)
      .sort((a, b) => Math.abs(a.data.price - Math.round(oldMeal.price / servings)) - Math.abs(b.data.price - Math.round(oldMeal.price / servings)))
      .slice(0, 4);

    const alternatives: ReorderAlternative[] = [];
    for (const alt of candidatePool) {
      const altDay =
        alt.data.menuSlot?.day && alt.data.menuSlot.day >= currentDay
          ? alt.data.menuSlot.day
          : alt.data.openDays.find((d) => d >= currentDay) ?? currentDay;
      const altMeal = calculateMeal(alt, c.ingredients, servings, {
        day: altDay,
        meal: oldMeal.meal,
      });
      const altFails = await checkStock(alt, oldMeal.meal, servings);
      alternatives.push({
        recipeId: alt.id,
        name: alt.name,
        image: alt.data.image,
        day: altDay,
        meal: oldMeal.meal,
        kcal: altMeal.kcal,
        price: altMeal.price,
        pricesByServing: { 1: recipePrice(alt, 1), 2: recipePrice(alt, 2) },
        canOrder: altFails.length === 0 || DEMO_CONFIG.bypassActualStockForPurchase,
        minutes: alt.data.minutes,
        stockNote: altFails.length
          ? "Tạm thiếu nguyên liệu"
          : "Đủ nguyên liệu tươi trong bếp",
      });
    }

    if (!exactMatch) {
      hasUnavailable = true;
      items.push({
        originalMealId: oldMeal.id,
        originalRecipeId: oldMeal.recipeId,
        originalName: oldMeal.name,
        image: oldMeal.image,
        mealSlot: oldMeal.meal,
        originalDay: oldMeal.day,
        servings,
        oldPrice: oldMeal.price,
        status: "UNAVAILABLE",
        statusReason:
          "Món này chưa mở bán hoặc không còn trong thực đơn tuần hiện tại.",
        stockStatus: "OUT_OF_STOCK",
        stockNote: "Ngừng mở bán trên thực đơn tuần này.",
        alternatives: alternatives.slice(0, 3),
      });
      continue;
    }

    const matchDay =
      exactMatch.data.menuSlot?.day && exactMatch.data.menuSlot.day >= currentDay
        ? exactMatch.data.menuSlot.day
        : exactMatch.data.openDays.find((d) => d >= currentDay) ?? currentDay;
    const liveMeal = calculateMeal(exactMatch, c.ingredients, servings, {
      day: matchDay,
      meal: oldMeal.meal,
    });
    const fails = await checkStock(exactMatch, oldMeal.meal, servings);
    const outByStock = fails.length > 0 && !DEMO_CONFIG.bypassActualStockForPurchase;

    if (outByStock) {
      hasUnavailable = true;
      items.push({
        originalMealId: oldMeal.id,
        originalRecipeId: oldMeal.recipeId,
        originalName: oldMeal.name,
        image: exactMatch.data.image,
        mealSlot: oldMeal.meal,
        originalDay: oldMeal.day,
        servings,
        oldPrice: oldMeal.price,
        status: "UNAVAILABLE",
        statusReason: fails[0] ?? "Nguyên liệu trong bếp tạm hết.",
        stockStatus: "OUT_OF_STOCK",
        stockNote: fails.join(" "),
        alternatives: alternatives.slice(0, 3),
      });
      continue;
    }

    const delta = liveMeal.price - oldMeal.price;
    const priceChanged = delta !== 0;
    if (priceChanged) hasPriceChange = true;
    estimatedSubtotal += liveMeal.price;

    items.push({
      originalMealId: oldMeal.id,
      originalRecipeId: oldMeal.recipeId,
      originalName: oldMeal.name,
      image: exactMatch.data.image,
      mealSlot: oldMeal.meal,
      originalDay: oldMeal.day,
      servings,
      oldPrice: oldMeal.price,
      status: priceChanged ? "PRICE_CHANGED" : "AVAILABLE",
      statusReason: priceChanged
        ? `Giá cập nhật ${delta > 0 ? "+" : ""}${currency(delta)} (cũ ${currency(oldMeal.price)} → mới ${currency(liveMeal.price)}).`
        : `Đang mở bán cho ${dateLabel(matchDay)}.`,
      stockStatus: fails.length > 0 ? "LOW_OR_ZERO_DEMO" : "IN_STOCK",
      stockNote:
        fails.length > 0
          ? "Bếp mở bán chế độ demo (phiếu thực nhập hiện 0 / chưa đủ)."
          : "Đủ nguyên liệu tươi trong kho bếp.",
      matchedRecipeId: exactMatch.id,
      matchedName: exactMatch.name,
      matchedDay: matchDay,
      newPrice: liveMeal.price,
      matchedPricesByServing: { 1: recipePrice(exactMatch, 1), 2: recipePrice(exactMatch, 2) },
      priceDelta: delta,
      alternatives: alternatives.slice(0, 3),
    });
  }

  return {
    orderId: order.id,
    orderTitle: order.snapshot.title,
    items,
    hasUnavailable,
    hasPriceChange,
    estimatedSubtotal,
  };
}

export async function createReorderDraft(
  s: Session,
  orderId: string,
  selections: { recipeId: string; servings: 1 | 2 }[],
) {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để đặt lại.", 401);
  if (!selections.length) {
    throw new AppError("Chọn ít nhất 1 món đang mở bán để tạo đơn đặt lại.", 422);
  }
  const orders = await getOrders(s);
  const oldOrder = orders.find((o) => o.id === orderId);
  if (!oldOrder) throw new AppError("Không tìm thấy đơn gốc.", 404);

  const c = await catalog(pool);
  const currentDay = today();
  const meals: Meal[] = [];
  for (const sel of selections) {
    const r = c.recipes.find(
      (item) =>
        item.id === sel.recipeId &&
        item.data.menuState === "OPEN" &&
        ((item.data.menuSlot?.day && item.data.menuSlot.day >= currentDay) ||
          item.data.openDays.some((d) => d >= currentDay)),
    );
    if (!r) {
      throw new AppError(
        `Món ${sel.recipeId} không còn mở bán trong thực đơn hiện tại. Hãy chọn món thay thế khác.`,
        409,
      );
    }
    const day =
      r.data.menuSlot?.day && r.data.menuSlot.day >= currentDay
        ? r.data.menuSlot.day
        : r.data.openDays.find((d) => d >= currentDay) ?? currentDay;
    const mealType = r.data.menuSlot?.meal ?? "DINNER";
    const computed = calculateMeal(r, c.ingredients, sel.servings, {
      day,
      meal: mealType,
    });
    meals.push({
      ...computed,
      id: `${r.id}-${meals.length + 1}`,
      originKind: "STANDARD",
      originLabel: `Đặt lại từ đơn ${oldOrder.id}`,
    });
  }

  const data: DraftData = totals({
    source: "STANDARD",
    title: `Đặt lại · ${oldOrder.id}`,
    servings: selections[0]?.servings ?? 1,
    meals,
    subtotal: 0,
    shipping: 0,
    total: 0,
  });
  return createDraft(s, data);
}

export async function createSupportTicket(
  s: Session,
  input: {
    orderId?: string | null;
    deliveryId?: string | null;
    category: SupportTicketCategory;
    subject: string;
    description: string;
  },
): Promise<CustomerSupportTicket> {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để gửi yêu cầu hỗ trợ.", 401);
  if (input.orderId) {
    const own = await pool.query(
      "SELECT id FROM orders WHERE id=$1 AND user_id=$2",
      [input.orderId, s.user.id],
    );
    if (!own.rowCount) {
      throw new AppError("Không tìm thấy đơn hàng gắn kèm yêu cầu hỗ trợ.", 404);
    }
  }
  if (input.deliveryId) {
    const delivery = await pool.query(
      "SELECT id FROM deliveries WHERE id=$1 AND order_id=$2",
      [input.deliveryId, input.orderId ?? null],
    );
    if (!delivery.rowCount) {
      throw new AppError("Lượt giao không thuộc đơn hàng đã chọn.", 422);
    }
  }
  const id = `SUP-${randomUUID().slice(0, 8).toUpperCase()}`;
  const res = await pool.query(
    `INSERT INTO customer_support_tickets(id,user_id,order_id,delivery_id,category,subject,description)
     VALUES($1,$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [
      id,
      s.user.id,
      input.orderId || null,
      input.deliveryId || null,
      input.category,
      input.subject.trim(),
      input.description.trim(),
    ],
  );
  const r = res.rows[0];
  return {
    id: String(r.id),
    user_id: String(r.user_id),
    order_id: r.order_id ? String(r.order_id) : null,
    delivery_id: r.delivery_id ? String(r.delivery_id) : null,
    category: r.category as SupportTicketCategory,
    subject: String(r.subject),
    description: String(r.description),
    status: r.status as CustomerSupportTicket["status"],
    kitchen_note: String(r.kitchen_note ?? ""),
    created_at: new Date(r.created_at).toISOString(),
  };
}

export async function changeAccountPassword(
  s: Session,
  currentPassword: string,
  newPassword: string,
) {
  if (!s.user) throw new AppError("Vui lòng đăng nhập để đổi mật khẩu.", 401);
  const res = await pool.query(
    "SELECT id, password_hash FROM users WHERE id=$1",
    [s.user.id],
  );
  const user = res.rows[0];
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    throw new AppError("Mật khẩu hiện tại chưa đúng.", 401);
  }
  if (currentPassword === newPassword) {
    throw new AppError("Mật khẩu mới cần khác mật khẩu hiện tại.", 422);
  }
  await pool.query("UPDATE users SET password_hash=$2 WHERE id=$1", [
    s.user.id,
    hashPassword(newPassword),
  ]);
  return { ok: true };
}

export async function requestPasswordReset(identifierRaw: string) {
  const identifier = identifierRaw.trim().toLowerCase();
  if (!identifier) {
    throw new AppError("Nhập email hoặc số điện thoại tài khoản.", 422);
  }
  const res = await pool.query(
    "SELECT id, email, phone, name FROM users WHERE lower(email)=$1 OR phone=$2 LIMIT 1",
    [identifier, identifierRaw.trim()],
  );
  if (!res.rowCount) {
    return {
      sent: true,
      demoHint:
        "Nếu email hoặc số điện thoại đã đăng ký trong hệ thống, mã khôi phục đã được tạo.",
    };
  }
  const user = res.rows[0];
  const code = String(randomBytes(3).readUIntBE(0, 3) % 900000 + 100000);
  await pool.query(
    `INSERT INTO password_resets(id,user_id,identifier,code_hash,expires_at)
     VALUES($1,$2,$3,$4,now()+interval '15 minutes')`,
    [randomUUID(), user.id, identifierRaw.trim(), hashResetCode(code)],
  );
  return {
    sent: true,
    demoCode: code,
    demoHint: `Môi trường demo chưa gửi email/SMS thật — mã xác nhận của ${user.name}: ${code} (hết hạn sau 15 phút).`,
  };
}

export async function confirmPasswordReset(
  identifierRaw: string,
  code: string,
  newPassword: string,
) {
  const identifier = identifierRaw.trim().toLowerCase();
  return transaction(async (db) => {
    const userRes = await db.query(
      "SELECT id FROM users WHERE lower(email)=$1 OR phone=$2 LIMIT 1",
      [identifier, identifierRaw.trim()],
    );
    if (!userRes.rowCount) {
      throw new AppError("Mã xác nhận hoặc tài khoản không hợp lệ.", 422);
    }
    const userId = userRes.rows[0].id as string;
    const tokenRes = await db.query(
      `SELECT id, code_hash FROM password_resets
       WHERE user_id=$1 AND used_at IS NULL AND expires_at>now()
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [userId],
    );
    const token = tokenRes.rows[0];
    if (!token || token.code_hash !== hashResetCode(code)) {
      throw new AppError("Mã khôi phục chưa đúng hoặc đã hết hạn.", 422);
    }
    await db.query("UPDATE password_resets SET used_at=now() WHERE id=$1", [
      token.id,
    ]);
    await db.query("UPDATE users SET password_hash=$2 WHERE id=$1", [
      userId,
      hashPassword(newPassword),
    ]);
    return { ok: true };
  });
}
