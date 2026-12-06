import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { DB } from "../src/lib/db";
import { availability, cartQuote, confirmOrder, savePlannerProfile } from "../src/lib/service";
import { localFixture, profile as plannerProfileFixture, week } from "./helpers/weekly-planner-fixture";
import { assignDefaultWindows } from "../src/lib/delivery-service";
import { kitchenOperation } from "../src/lib/kitchen-operations";
import { offeredRecipes } from "../src/lib/menu-meals";
import {
  DEMO_CONFIG,
  DEMO_DELIVERY_WINDOWS,
  DELIVERY_FEE_PER_LEG,
  SUPPORTED_DISTRICTS,
  addressFingerprint,
  allowedWindowsForMeal,
  defaultCutoffIso,
  groupDeliveryLegs,
  isSupportedDistrict,
  isWindowExpired,
  nextWeekdayOccurrence,
  resolveBookableSlot,
  resolveWindow,
  weeklyPackDayIsBookable,
} from "../src/lib/delivery-config";
import {
  buildCartDeliveryBatches,
  describeOrderCutoff,
  evaluateBundleProgress,
  evaluatePromoCode,
} from "../src/lib/cart-promotions";
import { addDays, today, totals } from "../src/lib/domain";
import { addressSchema } from "../src/lib/validation";
import { unifiedCartRequestSchema } from "../src/lib/shopping-cart";
import {
  DEFAULT_PAYMENT_SELECTION,
  detectCardBrand,
  formatCardNumber,
  paymentCtaLabel,
  validateAtmCard,
  validateInternationalCard,
} from "../src/lib/checkout-payment";
import type { DeliveryAddress, DraftData, Meal } from "../src/lib/types";
import type { Session } from "../src/lib/types";

function makeAddress(
  overrides: Partial<DeliveryAddress> = {},
): DeliveryAddress {
  return {
    id: "addr-1",
    label: "Nhà",
    name: "Nguyễn Minh",
    phone: "0909123456",
    district: "Quận 1",
    street: "123 Lê Lợi",
    address: "123 Lê Lợi",
    apartment: "",
    floor: "",
    gate: "",
    note: "",
    ...overrides,
  };
}

function makeMeal(overrides: Partial<Meal> = {}): Meal {
  const day = overrides.day ?? addDays(today(), 2);
  const mealType = overrides.meal ?? "LUNCH";
  const shift =
    overrides.shift ?? (mealType === "LUNCH" ? "LUNCH" : "EVENING");
  return {
    id: overrides.id ?? `${day}-${mealType}`,
    recipeId: "r-1",
    name: mealType === "LUNCH" ? "Cơm gà nướng" : "Bún thịt xào",
    image: "/images/dishes/M01.png",
    day,
    deliveryDay: day,
    meal: mealType,
    shift,
    deliveryWindow:
      overrides.deliveryWindow ??
      (shift === "LUNCH" ? "11:00-12:00" : "17:00-18:00"),
    servings: 1,
    kcal: 550,
    totalWeight: 420,
    price: 65000,
    minutes: 25,
    tools: ["Chảo"],
    steps: ["Nấu chín"],
    parts: [],
    version: 1,
    ...overrides,
  };
}

test("Checkout ignores stock; one packing confirmation deducts stock and records the inspection", async () => {
  const pg = new PGlite();
  const db = pg as unknown as DB;
  try {
    for (const file of (await readdir("db/migrations")).filter((name) => name.endsWith(".sql")).sort())
      await pg.exec(await readFile(`db/migrations/${file}`, "utf8"));
    const day = addDays(today(), 1);
    await pg.exec(`INSERT INTO users(id,email,name,password_hash,role,kitchen_permissions) VALUES
      ('buyer','buyer@example.test','Buyer','test','CUSTOMER', '{}'),
      ('chef','chef@example.test','Chef','test','KITCHEN',ARRAY['PREP','DISPATCH']);
      INSERT INTO sessions VALUES ('buyer-session','buyer', now()+interval '1 day');
      INSERT INTO ingredients(id,name,unit,kcal_100,source,weight_basis)
      VALUES ('qa-meat','Thịt thử','g',170,'fixture','RAW'), ('qa-veg','Rau thử','g',35,'fixture','RAW');`);
    const savedProfile = { ...plannerProfileFixture, age: 31, save: true, dislikes: ["Tỏi"] };
    await savePlannerProfile(db, "buyer", savedProfile);
    const { rows: [saved] } = await db.query("SELECT data FROM saved_profiles WHERE user_id=$1", ["buyer"]);
    assert.deepEqual(saved.data, { ...savedProfile, slots: [] });
    await db.query(`INSERT INTO recipes(id,name,status,data,reviewed_at,reviewed_by)
      VALUES('recipe','Món kiểm thử','APPROVED',$1,now(),'chef')`, [{
      image: "/fixture.webp", tools: ["Chảo"], steps: ["Sơ chế"], tags: [],
      description: "Thử luồng xuất nguyên liệu", minutes: 15, price: 65000, price2: 119000, openDays: [day],
      parts: [
        { ingredientId: "qa-meat", quantity: 100, min: 100, max: 100, prep: "Cắt" },
        { ingredientId: "qa-veg", quantity: 50, min: 50, max: 50, prep: "Rửa" },
      ],
    }]);
    await db.query(`INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by)
      VALUES('cycle',$1,'{}','chef')`, [day]);
    await db.query(`INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal,content_status,sale_status,recipe_refs,direct_sale)
      VALUES('published','cycle',$1,'LUNCH','APPROVED','OPEN',$2,true)`,
    [day, JSON.stringify([{ recipeId: "recipe", version: 1, option: 1, portions: 10 }])]);
    const [recipe] = await offeredRecipes(db);
    const threePortions = await cartQuote([
      { id: "pair-and-single", recipeId: recipe.id, quantity: 3, deliveryWindow: "10:00-11:00" },
    ], db);
    assert.deepEqual(threePortions.meals.map((meal) => [meal.servings, meal.price]), [[2, 119000], [1, 65000]]);
    const quote = await cartQuote([
      { id: "first", recipeId: recipe.id, quantity: 1, servings: 1, deliveryWindow: "10:00-11:00" },
      { id: "second", recipeId: recipe.id, quantity: 1, servings: 1, deliveryWindow: "11:00-12:00" },
    ], db);
    assert.deepEqual(await availability(db, quote.meals), []);
    await db.query(`INSERT INTO checkout_drafts(id,session_hash,user_id,data)
      VALUES('draft','buyer-session','buyer',$1)`, [quote]);
    const buyer: Session = { hash: "buyer-session", user: { id: "buyer", name: "Buyer", email: "buyer@example.test", role: "CUSTOMER" } };
    const chef: Session = { hash: "chef-session", user: { id: "chef", name: "Chef", email: "chef@example.test", role: "KITCHEN" } };
    const order = await confirmOrder(buyer, "draft", makeAddress(), db);
    assert.equal((await confirmOrder(buyer, "draft", makeAddress(), db)).id, order.id);
    assert.deepEqual((await db.query("SELECT * FROM inventory_stock")).rows, []);
    assert.deepEqual((await db.query("SELECT * FROM inventory_allocations")).rows, []);
    assert.deepEqual((await db.query("SELECT * FROM inventory_movements")).rows, []);
    assert.equal((await db.query("SELECT revision FROM inventory_state WHERE id=1")).rows[0].revision, 1);
    const { rows: legs } = await db.query("SELECT id,version FROM deliveries WHERE order_id=$1 ORDER BY delivery_window", [order.id]);
    assert.equal(legs.length, 2);
    const deliveryAction = (leg: { id: string; version: number }, status = "PACKED") => ({
      deliveryId: leg.id, version: leg.version, status,
      requestId: crypto.randomUUID(), confirmed: true,
    });
    async function updateDelivery(body: ReturnType<typeof deliveryAction>) {
      await pg.exec("BEGIN");
      try {
        const result = await kitchenOperation("kitchen/delivery-status", body, chef, db);
        await pg.exec("COMMIT");
        return result;
      } catch (error) {
        await pg.exec("ROLLBACK");
        throw error;
      }
    }
    await db.query("INSERT INTO inventory_stock(day,ingredient_id,received) VALUES($1,'qa-meat',200)", [day]);
    const first = deliveryAction(legs[0]);
    await assert.rejects(() => updateDelivery(first), /thực nhập chưa đủ/);
    assert.equal(Number((await db.query("SELECT consumed FROM inventory_stock")).rows[0].consumed), 0);
    const unchanged = (await db.query("SELECT status,issued_at,packed_at FROM deliveries WHERE id=$1", [legs[0].id])).rows[0];
    assert.deepEqual(unchanged, { status: "CONFIRMED", issued_at: null, packed_at: null });
    await db.query("INSERT INTO inventory_stock(day,ingredient_id,received) VALUES($1,'qa-veg',100)", [day]);
    await updateDelivery(first);
    assert.equal((await updateDelivery(first)).reused, true);
    const firstPacked = (await db.query("SELECT id,status,version,issued_at,packed_at FROM deliveries WHERE id=$1", [legs[0].id])).rows[0];
    assert.equal(firstPacked.status, "PACKED");
    assert.ok(firstPacked.issued_at);
    assert.ok(firstPacked.packed_at);
    const firstKit = (await db.query("SELECT status,checklist FROM kitchen_kits WHERE delivery_id=$1", [firstPacked.id])).rows[0];
    assert.equal(firstKit.status, "PACKED");
    assert.equal(firstKit.checklist.inspection.actor, "chef");
    assert.equal(firstKit.checklist.inspection.checked, true);
    const consumed = async () => (await db.query("SELECT ingredient_id,consumed FROM inventory_stock ORDER BY ingredient_id")).rows.map((row) => Number(row.consumed));
    assert.deepEqual(await consumed(), [100, 50]);
    await updateDelivery(deliveryAction(firstPacked, "HANDED_OFF"));
    await updateDelivery(deliveryAction({ ...firstPacked, version: firstPacked.version + 1 }, "DELIVERED"));
    assert.equal((await db.query("SELECT status FROM deliveries WHERE id=$1", [firstPacked.id])).rows[0].status, "DELIVERED");
    assert.deepEqual(await consumed(), [100, 50]);
    await updateDelivery(deliveryAction(legs[1], "PREPARING"));
    await updateDelivery(deliveryAction({ ...legs[1], version: legs[1].version + 1 }));
    assert.deepEqual(await consumed(), [200, 100]);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM inventory_movements WHERE kind='ISSUE_PREP'")).rows[0].count, 4);
    assert.deepEqual((await db.query("SELECT * FROM inventory_allocations")).rows, []);
  } finally {
    await pg.close();
  }
});

test("Vùng giao hàng chỉ nhận 4 quận hỗ trợ và chặn địa chỉ ngoài vùng", () => {
  for (const d of SUPPORTED_DISTRICTS) {
    assert.equal(isSupportedDistrict(d), true);
  }
  assert.equal(isSupportedDistrict("TP. Thủ Đức"), false);

  const outZone = addressSchema.safeParse({
    label: "Nhà",
    name: "Trần An",
    phone: "0909123456",
    district: "TP. Thủ Đức",
    street: "10 Võ Văn Ngân",
  });
  assert.equal(outZone.success, false);

  const sneakyText = addressSchema.safeParse({
    label: "Nhà",
    name: "Trần An",
    phone: "0909123456",
    district: "Quận 1",
    street: "10 Nguyễn Thị Thập, Quận 7",
  });
  assert.equal(sneakyText.success, false);

  const validOffice = addressSchema.safeParse({
    label: "Công ty",
    name: "Trần An",
    phone: "0909123456",
    district: "Quận 3",
    street: "45 Võ Văn Tần",
    floor: "Tầng 6",
    gate: "Cổng B",
  });
  assert.equal(validOffice.success, true);
});

test("Địa chỉ nhận tên đường ngắn và yêu cầu nhập số nhà, tên đường", () => {
  const recipient = { name: "Trần An", phone: "0909123456", district: "Bình Thạnh" };
  const address = addressSchema.parse({ ...recipient, street: " 15 D5 " });
  assert.equal(address.street, "15 D5");
  assert.equal(address.address, "15 D5");
  assert.equal(addressSchema.safeParse({ ...recipient, street: "   " }).success, false);
});

test("Khung giờ mẫu cho trưa và tối, gộp trưa-tối và tách lượt khi khác địa chỉ hoặc khung giờ", () => {
  assert.equal(DEMO_DELIVERY_WINDOWS.length, 4);
  assert.deepEqual(
    allowedWindowsForMeal("LUNCH").map((w) => w.id),
    ["10:00-11:00", "11:00-12:00"],
  );
  assert.deepEqual(
    allowedWindowsForMeal("DINNER").map((w) => w.id),
    ["10:00-11:00", "11:00-12:00", "16:00-17:00", "17:00-18:00"],
  );

  const home = makeAddress({ id: "home", label: "Nhà", street: "12 Lê Lợi" });
  const office = makeAddress({
    id: "office",
    label: "Công ty",
    district: "Quận 3",
    street: "88 Pasteur",
  });
  assert.notEqual(addressFingerprint(home), addressFingerprint(office));

  const wed = addDays(today(), 3);
  const lunchWed = makeMeal({
    id: "wed-lunch",
    day: wed,
    meal: "LUNCH",
    shift: "LUNCH",
    deliveryWindow: "11:00-12:00",
    deliveryAddress: home,
  });
  const dinnerWedEvening = makeMeal({
    id: "wed-dinner",
    day: wed,
    meal: "DINNER",
    shift: "EVENING",
    deliveryWindow: "17:00-18:00",
    deliveryAddress: home,
  });

  // Giao riêng trưa và tối -> 2 lượt = 30.000đ
  const splitDraft = totals({
    source: "STANDARD",
    title: "Test split",
    servings: 1,
    meals: [lunchWed, dinnerWedEvening],
    subtotal: 0,
    shipping: 0,
    total: 0,
  } satisfies DraftData);
  assert.equal(splitDraft.shipping, 2 * DELIVERY_FEE_PER_LEG);

  // Gộp tối nhận chung trưa cùng địa chỉ -> 1 lượt = 15.000đ
  const dinnerWedMerged: Meal = {
    ...dinnerWedEvening,
    shift: "LUNCH",
    deliveryWindow: "11:00-12:00",
  };
  const mergedLegs = groupDeliveryLegs([lunchWed, dinnerWedMerged], home);
  assert.equal(mergedLegs.length, 1);
  assert.equal(mergedLegs[0].isMergedLunchDinner, true);
  const mergedDraft = totals({
    source: "STANDARD",
    title: "Test merged",
    servings: 1,
    meals: [lunchWed, dinnerWedMerged],
    subtotal: 0,
    shipping: 0,
    total: 0,
  } satisfies DraftData);
  assert.equal(mergedDraft.shipping, DELIVERY_FEE_PER_LEG);

  // Cùng khung giờ trưa nhưng khác địa chỉ -> 2 lượt = 30.000đ
  const dinnerDifferentAddress: Meal = {
    ...dinnerWedMerged,
    deliveryAddress: office,
  };
  const splitAddrLegs = groupDeliveryLegs([lunchWed, dinnerDifferentAddress]);
  assert.equal(splitAddrLegs.length, 2);
  const splitAddrDraft = totals({
    source: "STANDARD",
    title: "Test diff address",
    servings: 1,
    meals: [lunchWed, dinnerDifferentAddress],
    subtotal: 0,
    shipping: 0,
    total: 0,
  } satisfies DraftData);
  assert.equal(splitAddrDraft.shipping, 2 * DELIVERY_FEE_PER_LEG);
});

test("Hạn chốt đổi giờ theo Asia/Ho_Chi_Minh và schema giỏ chung món lẻ + gói tuần", () => {
  const futureDay = addDays(today(), 2);
  const pastDay = addDays(today(), -1);
  assert.equal(
    isWindowExpired(futureDay, "11:00-12:00", defaultCutoffIso(futureDay, "11:00-12:00")),
    false,
  );
  assert.equal(
    isWindowExpired(pastDay, "11:00-12:00", defaultCutoffIso(pastDay, "11:00-12:00")),
    true,
  );
  assert.equal(resolveWindow("10:00-11:00", "LUNCH").id, "10:00-11:00");

  const parsed = unifiedCartRequestSchema.safeParse({
    items: [
      {
        recipeId: "recipe-1",
        quantity: 2,
      },
    ],
    weeklyPacks: [
      {
        id: "wp-1",
        packId: "balanced",
        weekStart: futureDay,
        dayIndices: [0, 2, 4],
        servings: 2,
        revision: 1,
      },
    ],
  });
  assert.equal(parsed.success, true);
});

test("Bundle tracker 3/5 bữa, mã giảm giá, gom đợt giao hạn tươi & totals", () => {
  const retail = evaluateBundleProgress(130000, 2, 0);
  assert.equal(retail.tier, "RETAIL");
  assert.equal(retail.bundleDiscount, 0);
  assert.equal(retail.mealsNeededForNext, 1);

  const pack3 = evaluateBundleProgress(210000, 3, 0);
  assert.equal(pack3.tier, "PACK_3");
  assert.equal(pack3.bundleDiscount, 10500);
  assert.equal(pack3.mealsNeededForNext, 2);

  const pack5 = evaluateBundleProgress(350000, 5, 0);
  assert.equal(pack5.tier, "PACK_5");
  assert.equal(pack5.bundleDiscount, 35000);

  const promoOk = evaluatePromoCode("APOINT10", 200000, 15000);
  assert.equal(promoOk.valid, true);
  assert.equal(promoOk.discount, 20000);

  const promoFail = evaluatePromoCode("APOINT10", 100000, 15000);
  assert.equal(promoFail.valid, false);

  const tomorrow = addDays(today(), 1);
  const cutoffMsg = describeOrderCutoff(tomorrow, "LUNCH");
  assert.ok(cutoffMsg.includes("20:00"));

  const batches = buildCartDeliveryBatches([
    {
      id: "1",
      name: "Món A",
      cookDay: tomorrow,
      cookMeal: "LUNCH",
      servings: 1,
      quantity: 1,
      origin: "Món lẻ",
      hasFreshIngredients: true,
    },
    {
      id: "2",
      name: "Món B",
      cookDay: tomorrow,
      cookMeal: "DINNER",
      servings: 2,
      quantity: 1,
      origin: "Món lẻ",
      hasFreshIngredients: true,
    },
  ]);
  assert.equal(batches.length, 2);
  assert.ok(batches[0].freshRuleNote.includes("24h"));

  const mealA = makeMeal({ id: "m-a", day: tomorrow, meal: "LUNCH", shift: "LUNCH", price: 100000 });
  const mealB = makeMeal({ id: "m-b", day: tomorrow, meal: "DINNER", shift: "EVENING", price: 100000 });
  const quoted = totals({
    source: "STANDARD",
    title: "Promo test",
    servings: 1,
    meals: [mealA, mealB],
    bundleDiscount: 10000,
    promoCode: "APOINT10",
    promoDiscount: 19000,
    subtotal: 0,
    shipping: 0,
    total: 0,
  });
  assert.equal(quoted.subtotal, 200000);
  assert.equal(quoted.shipping, 30000);
  assert.equal(quoted.discount, 29000);
  assert.equal(quoted.total, 201000);

  assert.equal(DEMO_CONFIG.allowPastMenuItemsInDemo, true);
  const pastDay = addDays(today(), -2);
  const rolledForward = nextWeekdayOccurrence(pastDay);
  assert.ok(rolledForward >= today());
  assert.equal(rolledForward, addDays(pastDay, 7));
  assert.equal(nextWeekdayOccurrence(tomorrow), tomorrow);
});

test("Weekly-pack dates stay in the selected week and require both meals to remain open", async () => {
  const start = "2026-11-30";
  const sunday = "2026-12-06";
  const morning = Date.parse(`${sunday}T08:00:00+07:00`);
  const afterLunchCutoff = Date.parse(`${sunday}T10:00:00+07:00`);
  const originalDates = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  assert.deepEqual(originalDates.filter((day) => weeklyPackDayIsBookable(day, morning)), [sunday]);
  assert.deepEqual(originalDates.filter((day) => weeklyPackDayIsBookable(day, afterLunchCutoff)), []);
  assert.equal(weeklyPackDayIsBookable("2026-12-07", afterLunchCutoff), true);

  const noQueries = { query: async () => { throw new Error("Expired pack must fail before fetching delivery slots"); } } as unknown as DB;
  await assert.rejects(
    assignDefaultWindows(noQueries, [makeMeal({ day: sunday, meal: "LUNCH", originKind: "WEEKLY_PACK" })], afterLunchCutoff),
    /hết khung nhận/,
  );

  const fixture = localFixture();
  const db = {
    query: (sql: string, args?: unknown[]) =>
      sql.includes("FROM meal_kits") ? Promise.resolve({ rows: [], rowCount: 0 }) : fixture.db.query(sql, args),
  } as DB;
  const pack = { id: "pack-cart", packId: "pack", weekStart: week, dayIndices: [6], servings: 1, revision: 2 };
  const quote = await cartQuote({ weeklyPacks: [pack] }, db);
  assert.deepEqual(quote.meals.map((meal) => [meal.day, meal.deliveryDay]), [
    [addDays(week, 6), addDays(week, 6)], [addDays(week, 6), addDays(week, 6)],
  ]);
  await assert.rejects(cartQuote({ weeklyPacks: [{ ...pack, weekStart: addDays(week, 7) }] }, db), /ngừng phục vụ/);
});

test("resolveBookableSlot tự động dời sang khung/buổi tiếp theo trong ngày hoặc ngày tiếp theo khi quá giờ", () => {
  const day = "2026-12-03";
  const nextDay = "2026-12-04";

  // 09:15 -> 10:00-11:00 đã quá hạn 09:00, tự dời sang khung tiếp theo 11:00-12:00 cùng ngày
  const at0915 = Date.parse("2026-12-03T09:15:00+07:00");
  assert.deepEqual(resolveBookableSlot(day, "LUNCH", "10:00-11:00", at0915), {
    day,
    deliveryWindow: "11:00-12:00",
    shift: "LUNCH",
  });

  // 11:30 -> bữa trưa đã hết giờ trong ngày (quá 10:00) => dời sang ngày tiếp theo; bữa tối 17:00-18:00 vẫn đặt được hôm nay
  const at1130 = Date.parse("2026-12-03T11:30:00+07:00");
  assert.deepEqual(resolveBookableSlot(day, "LUNCH", "11:00-12:00", at1130), {
    day: nextDay,
    deliveryWindow: "11:00-12:00",
    shift: "LUNCH",
  });
  assert.deepEqual(resolveBookableSlot(day, "DINNER", "11:00-12:00", at1130), {
    day,
    deliveryWindow: "17:00-18:00",
    shift: "EVENING",
  });

  // 15:15 -> 16:00-17:00 đã quá hạn 15:00, tự dời sang khung tối tiếp theo 17:00-18:00 cùng ngày
  const at1515 = Date.parse("2026-12-03T15:15:00+07:00");
  assert.deepEqual(resolveBookableSlot(day, "DINNER", "16:00-17:00", at1515), {
    day,
    deliveryWindow: "17:00-18:00",
    shift: "EVENING",
  });

  // 22:32 -> cả trưa và tối 03/12 đều đã quá giờ chốt => dời sang ngày tiếp theo 04/12
  const at2232 = Date.parse("2026-12-03T22:32:00+07:00");
  assert.deepEqual(resolveBookableSlot(day, "LUNCH", "11:00-12:00", at2232), {
    day: nextDay,
    deliveryWindow: "11:00-12:00",
    shift: "LUNCH",
  });
  assert.deepEqual(resolveBookableSlot(day, "DINNER", "17:00-18:00", at2232), {
    day: nextDay,
    deliveryWindow: "17:00-18:00",
    shift: "EVENING",
  });
});

test("Tùy chọn tốc độ giao hàng, mã GIAM20K/FREESHIP, nhận diện thẻ và nhãn CTA thanh toán", () => {
  const day = addDays(today(), 2);
  const lunch = makeMeal({ id: "m1", day, meal: "LUNCH", price: 100000 });
  const priorityDraft = totals({
    source: "STANDARD",
    title: "Test speed",
    servings: 1,
    deliverySpeed: "PRIORITY",
    meals: [lunch],
    subtotal: 0,
    shipping: 0,
    total: 0,
  });
  assert.equal(priorityDraft.shipping, 25000);
  assert.equal(priorityDraft.total, 125000);

  const saverDraft = totals({
    source: "STANDARD",
    title: "Test speed",
    servings: 1,
    deliverySpeed: "SAVER",
    meals: [lunch],
    subtotal: 0,
    shipping: 0,
    total: 0,
  });
  assert.equal(saverDraft.shipping, 10000);
  assert.equal(saverDraft.total, 110000);

  const giam20k = evaluatePromoCode("GIAM20K", 100000, 15000);
  assert.equal(giam20k.valid, true);
  assert.equal(giam20k.discount, 20000);

  const freeship = evaluatePromoCode("FREESHIP", 100000, 25000);
  assert.equal(freeship.valid, true);
  assert.equal(freeship.discount, 25000);

  assert.equal(detectCardBrand("41112222"), "Visa");
  assert.equal(detectCardBrand("52001234"), "Mastercard");
  assert.equal(detectCardBrand("35280000"), "JCB");
  assert.equal(formatCardNumber("4242424242424242"), "4242 4242 4242 4242");

  const cardErrs = validateInternationalCard({
    mode: "new",
    savedLast4: "4242",
    savedBrand: "Visa",
    number: "123",
    expiry: "19/28",
    cvv: "1",
  });
  assert.ok(cardErrs.number && cardErrs.expiry && cardErrs.cvv);
  assert.ok(validateAtmCard("9704"));
  assert.equal(validateAtmCard("9704000011112222"), undefined);

  assert.equal(paymentCtaLabel(DEFAULT_PAYMENT_SELECTION), "Đặt hàng");
  assert.equal(
    paymentCtaLabel({ ...DEFAULT_PAYMENT_SELECTION, group: "vietqr" }),
    "Tạo mã VietQR",
  );
  assert.equal(
    paymentCtaLabel({
      ...DEFAULT_PAYMENT_SELECTION,
      group: "ewallet",
      ewalletId: "momo",
    }),
    "Thanh toán qua MoMo",
  );
});
