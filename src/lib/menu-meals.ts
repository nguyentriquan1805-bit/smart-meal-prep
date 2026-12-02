import { z } from "zod";
import { randomUUID } from "node:crypto";
import { pool, transaction, type DB } from "./db";
import { AppError } from "./errors";
import { recipePrice } from "./recipe-pricing";
import { lockInventory, menuStock } from "./inventory";
import { stockDay, canonical } from "./stock-workflow";
import { requireKitchenPermission } from "./kitchen-permissions";
import { validKitchenRecipe, weeklyMenuQuantities } from "./weekly-menu";
import type { MenuCycle } from "./kitchen-menu";
import type { Recipe, Ingredient, Session, Meal } from "./types";
export type MenuMeal = {
  id: string;
  cycle_id: string;
  day: string;
  meal: "LUNCH" | "DINNER";
  content_status: string;
  sale_status: string;
  direct_sale?: boolean;
  recipe_refs: {
    recipeId: string;
    version: number;
    option: number;
    portions: number;
    menuOrigin?: "CHEF" | "WEB";
  }[];
  version: number;
  approved_at?: string;
  opened_at?: string;
};
export async function menuMeals(db: DB = pool) {
  return (await db.query("SELECT * FROM kitchen_menu_meals ORDER BY day,meal"))
    .rows as MenuMeal[];
}
export async function invalidateRecipeMeals(db: DB, recipeId: string) {
  await db.query(
    "UPDATE kitchen_menu_meals SET content_status='NEEDS_REVIEW',sale_status='PAUSED',version=version+1 WHERE recipe_refs @> jsonb_build_array(jsonb_build_object('recipeId',$1::text))",
    [recipeId],
  );
}
export async function serviceFailures(
  db: DB,
  meals: (Pick<Meal, "day" | "deliveryDay" | "shift" | "servings" | "name"> & {
    meal?: Meal["meal"];
  })[],
  lock = false,
  opening = false,
) {
  const errors: string[] = [];
  for (const key of [
    ...new Set(
      meals.flatMap((m) => [
        m.deliveryDay + "|" + m.shift,
        m.day +
          "|" +
          (m.meal ? (m.meal === "LUNCH" ? "LUNCH" : "EVENING") : m.shift),
      ]),
    ),
  ].sort()) {
    const [day, shift] = key.split("|");
    const slot = (
      await db.query(
        `SELECT * FROM delivery_shifts WHERE day=$1 AND shift=$2 ${lock ? "FOR UPDATE" : ""}`,
        [day, shift],
      )
    ).rows[0];
    if (
      !slot?.opens_at ||
      !slot.cutoff_at ||
      !slot.prep_at ||
      !slot.handoff_at ||
      !slot.handoff_end_at ||
      !slot.capacity_servings
    ) {
      errors.push(`${day}: bếp chưa cấu hình giờ và số phần của ca.`);
      continue;
    }
    const now = Date.now();
    if (
      (!opening && now < new Date(slot.opens_at).getTime()) ||
      now >= new Date(slot.cutoff_at).getTime()
    )
      errors.push(`${day}: ngoài thời gian nhận đơn của ca.`);
    const portions = meals
      .filter((m) => m.deliveryDay === day && m.shift === shift)
      .reduce((n, m) => n + m.servings, 0);
    if (
      meals.some((m) => m.deliveryDay === day && m.shift === shift) &&
      Number(slot.booked) + 1 > Number(slot.capacity)
    )
      errors.push(`${day}: ca giao đã hết chỗ.`);
    const menu = (
      await db.query(
        "SELECT (recipe_refs->0->>'portions')::integer portions FROM kitchen_menu_meals WHERE day=$1 AND meal=$2 AND content_status='APPROVED' AND sale_status='OPEN' LIMIT 1",
        [day, shift === "LUNCH" ? "LUNCH" : "DINNER"],
      )
    ).rows[0];
    if (
      !opening &&
      menu &&
      Number(slot.booked_servings) + portions > Number(menu.portions)
    )
      errors.push(`${day}: bữa đã hết số phần được bếp duyệt.`);
    if (
      Number(slot.booked_servings) + portions >
      Number(slot.capacity_servings)
    )
      errors.push(`${day}: ca đã hết năng lực chia phần.`);
  }
  return errors;
}
export async function offeredRecipes(db: DB, planning = false) {
  const states = (
    await db.query(
      `SELECT m.* FROM kitchen_menu_meals m JOIN kitchen_menu_cycles c ON c.id=m.cycle_id WHERE c.status!='ARCHIVED' AND m.content_status='APPROVED' ${planning ? "" : "AND m.sale_status='OPEN'"} ORDER BY m.day,m.meal,m.id`,
    )
  ).rows as MenuMeal[];
  const recipes: Recipe[] = [];
  const ids = [
    ...new Set(
      states.flatMap((state) => state.recipe_refs.map((ref) => ref.recipeId)),
    ),
  ];
  if (!ids.length) return recipes;
  const source = (
    await db.query(
      "SELECT * FROM recipes WHERE archived_at IS NULL AND id=ANY($1::text[])",
      [ids],
    )
  ).rows as Recipe[];
  for (const state of states) {
    if (
      (state.direct_sale
        ? state.recipe_refs.length < 1
        : state.recipe_refs.length !== 3) ||
      state.recipe_refs.some(
        (ref) =>
          !source.some(
            (r) =>
              r.id === ref.recipeId &&
              r.version === ref.version &&
              r.status !== "DRAFT" &&
              r.reviewed_at &&
              r.reviewed_by,
          ),
      )
    )
      continue;
    for (const ref of state.recipe_refs) {
      const r = source.find((r) => r.id === ref.recipeId)!;
      recipes.push({
        ...r,
        id: `offer-${state.id}-${ref.option}`,
        status: "SELLING",
        data: {
          ...r.data,
          menuOrigin: ref.menuOrigin ?? r.data.menuOrigin,
          openDays: [state.day],
          menuState: state.sale_status,
          directSale: !!state.direct_sale,
          sourceRecipeId: r.id,
          sourceVersion: r.version,
          menuSlot: {
            cycleId: state.cycle_id,
            day: state.day,
            meal: state.meal,
            option: ref.option,
          },
        },
      });
    }
  }
  return recipes;
}
export async function refreshMenuKits(
  db: DB,
  day: string,
  suppliedRecipes?: Recipe[],
) {
  const recipes = suppliedRecipes ?? (await offeredRecipes(db));
  await db.query(
    "UPDATE meal_kits SET active=false WHERE data->>'inventoryDay'=$1",
    [day],
  );
  const groups = ["LUNCH", "DINNER"].map((meal) =>
    recipes.filter(
      (r) => r.data.menuSlot?.day === day && r.data.menuSlot.meal === meal,
    ),
  );
  async function kit(groups: Recipe[][], suffix: string) {
    const defaults = groups.map(
      (g) =>
        [...g].sort(
          (a, b) => a.data.menuSlot!.option - b.data.menuSlot!.option,
        )[0],
    );
    const price = defaults.reduce((n, r) => n + r.data.price, 0);
    const id = "menu-" + day + "-" + suffix;
    await db.query(
      "INSERT INTO meal_kits(id,name,active,data) VALUES($1,$2,true,$3) ON CONFLICT(id) DO UPDATE SET active=true,name=$2,data=$3",
      [
        id,
        `Thực đơn ${day} · ${suffix === "DAY" ? "trưa và tối" : suffix === "LUNCH" ? "bữa trưa" : "bữa tối"}`,
        {
          inventoryDay: day,
          directSale: defaults.every((recipe) => recipe.data.directSale),
          description:
            "Nguyên liệu chia phần theo món đã duyệt. Hai món thay thế xuất hiện khi đổi món.",
          image: "/images/kit-five.png",
          recipes: defaults.map((r) => r.id),
          recipeOptions: groups.map((g) =>
            g
              .sort((a, b) => a.data.menuSlot!.option - b.data.menuSlot!.option)
              .map((r) => r.id),
          ),
          schedule: defaults.map((r) => ({
            dayOffset: 0,
            meal: r.data.menuSlot!.meal,
          })),
          price1: price,
          price2: defaults.reduce(
            (total, recipe) => total + recipePrice(recipe, 2),
            0,
          ),
          openDays: [day],
        },
      ],
    );
  }
  for (let i = 0; i < groups.length; i++)
    if (
      groups[i].length === 3 ||
      (groups[i].length > 0 &&
        groups[i].every((recipe) => recipe.data.directSale))
    )
      await kit([groups[i]], i === 0 ? "LUNCH" : "DINNER");
  if (
    groups.every(
      (g) =>
        g.length === 3 ||
        (g.length > 0 && g.every((recipe) => recipe.data.directSale)),
    )
  )
    await kit(groups, "DAY");
}
export async function menuMealAction(
  path: string,
  raw: unknown,
  s: Session,
  testDb?: DB,
) {
  const v = z
    .object({
      id: z.string(),
      day: stockDay,
      meal: z.enum(["LUNCH", "DINNER"]),
      action: z.enum([
        "SUBMIT",
        "APPROVE",
        "OPEN",
        "PAUSE",
        "CLOSE",
        "REPLACE",
        "PORTIONS",
      ]),
      version: z.number().int(),
      requestId: z.uuid(),
      confirmed: z.boolean().optional(),
      recipeId: z.string().optional(),
      option: z.number().int().min(1).max(3).optional(),
      portions: z.number().int().min(1).max(500).optional(),
    })
    .parse(raw);
  const execute = async (db: DB) => {
    await requireKitchenPermission(db, s, "MENU");
    await lockInventory(db);
    const prior = (
      await db.query("SELECT * FROM kitchen_audit WHERE request_id=$1", [
        v.requestId,
      ])
    ).rows[0];
    if (prior) {
      if (
        JSON.stringify(canonical(prior.after_data.request)) !==
        JSON.stringify(canonical(v))
      )
        throw new AppError("Mã yêu cầu đã dùng cho dữ liệu khác.", 409);
      return { ok: true, reused: true };
    }
    const cycle = (
      await db.query(
        "SELECT * FROM kitchen_menu_cycles WHERE id=$1 FOR UPDATE",
        [v.id],
      )
    ).rows[0] as MenuCycle;
    if (!cycle || cycle.status === "ARCHIVED")
      throw new AppError("Menu không còn hoạt động.", 404);
    const id = v.id + "-" + v.day + "-" + v.meal;
    await db.query(
      "INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [id, v.id, v.day, v.meal],
    );
    const state = (
      await db.query(
        "SELECT * FROM kitchen_menu_meals WHERE id=$1 FOR UPDATE",
        [id],
      )
    ).rows[0] as MenuMeal;
    if (state.version !== v.version)
      throw new AppError("Bữa đã thay đổi; tải lại rồi kiểm tra.", 409);
    const entries = cycle.data.entries.filter(
      (e) => e.day === v.day && e.meal === v.meal,
    );
    if (entries.length !== 3)
      throw new AppError("Bữa cần đúng ba món khác nhau.", 422);
    const before = { state, entries: structuredClone(entries) };
    if (v.action === "REPLACE" || v.action === "PORTIONS") {
      if (state.sale_status === "OPEN")
        throw new AppError("Tạm dừng bữa trước khi sửa menu.", 409);
      if (v.action === "REPLACE") {
        if (!v.recipeId || !v.option)
          throw new AppError("Chọn món và vị trí cần thay.");
        entries.find((e) => e.option === v.option)!.recipeId = v.recipeId;
      } else {
        if (!v.portions) throw new AppError("Nhập số phần.");
        entries.forEach((e) => (e.portions = v.portions!));
      }
      if (new Set(entries.map((e) => e.recipeId)).size !== 3)
        throw new AppError("Ba món trong cùng bữa phải khác nhau.");
    }
    const ingredients = (
      await db.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
    ).rows as Ingredient[];
    const recipes = (
      await db.query(
        "SELECT * FROM recipes WHERE archived_at IS NULL AND id=ANY($1::text[])",
        [entries.map((e) => e.recipeId)],
      )
    ).rows as Recipe[];
    if (["APPROVE", "OPEN", "REPLACE", "PORTIONS"].includes(v.action)) {
      if (
        recipes.length !== 3 ||
        new Set(recipes.map((r) => r.name.trim().toLocaleLowerCase("vi")))
          .size !== 3 ||
        recipes.some(
          (r) => !validKitchenRecipe(r, ingredients, cycle.data.constraints),
        )
      )
        throw new AppError(
          "Món thiếu hoặc không đạt ràng buộc nguyên liệu, dị ứng, thời gian, giá hay kcal.",
          422,
        );
      const stock = await menuStock(db, cycle.start_day, v.action === "OPEN");
      const shiftState = (
        await db.query(
          "SELECT booked_servings FROM delivery_shifts WHERE day=$1 AND shift=$2",
          [v.day, v.meal === "LUNCH" ? "LUNCH" : "EVENING"],
        )
      ).rows[0];
      if (
        v.action === "PORTIONS" &&
        entries[0].portions < Number(shiftState?.booked_servings ?? 0)
      )
        throw new AppError("Không giảm số phần dưới công việc đã nhận.", 409);
      const remainingEntries = entries.map((e) => ({
        ...e,
        portions: Math.max(
          0,
          e.portions - Number(shiftState?.booked_servings ?? 0),
        ),
      }));
      if (
        weeklyMenuQuantities(
          remainingEntries,
          recipes,
          stock,
          cycle.start_day,
        ).some((e) => e.suggestedPortions < e.portions)
      )
        throw new AppError(
          v.action === "OPEN"
            ? "Thực nhập còn khả dụng không đủ số phần của bữa."
            : "Dự kiến đúng ngày không đủ số phần của bữa.",
          409,
        );
    }
    if (v.action === "APPROVE") {
      if (
        recipes.some((r) =>
          r.data.parts.some((p) => {
            const i = ingredients.find((i) => i.id === p.ingredientId);
            return !i?.weight_basis || i.weight_basis === "UNCONFIRMED";
          }),
        )
      )
        throw new AppError(
          "Xác nhận cơ sở cân trước/sau sơ chế của mọi nguyên liệu trong danh mục.",
          422,
        );
      if (
        !v.confirmed ||
        recipes.some(
          (r) => r.status === "DRAFT" || !r.reviewed_at || !r.reviewed_by,
        )
      )
        throw new AppError(
          "Cần duyệt cả ba phiên bản công thức và xác nhận nội dung bữa.",
          422,
        );
      const refs = entries.map((e) => ({
        recipeId: e.recipeId,
        version: recipes.find((r) => r.id === e.recipeId)!.version,
        option: e.option,
        portions: e.portions,
        menuOrigin:
          e.menuOrigin ??
          recipes.find((r) => r.id === e.recipeId)?.data.menuOrigin,
      }));
      await db.query(
        "UPDATE kitchen_menu_meals SET content_status='NEEDS_REVIEW',sale_status='PAUSED',version=version+1 WHERE day=$1 AND meal=$2 AND id!=$3 AND content_status='APPROVED'",
        [v.day, v.meal, id],
      );
      for (const r of recipes)
        await db.query(
          "INSERT INTO recipe_revisions(recipe_id,version,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
          [
            r.id,
            r.version,
            r.name,
            r.status,
            r.data,
            r.reviewed_by,
            r.reviewed_at,
          ],
        );
      await db.query(
        "UPDATE kitchen_menu_meals SET content_status='APPROVED',sale_status='WAITING_STOCK',recipe_refs=$2,approved_by=$3,approved_at=now(),version=version+1 WHERE id=$1",
        [id, JSON.stringify(refs), s.user!.id],
      );
    } else if (v.action === "OPEN") {
      if (
        !v.confirmed ||
        state.content_status !== "APPROVED" ||
        state.recipe_refs.some(
          (ref) =>
            !recipes.some(
              (r) =>
                r.id === ref.recipeId &&
                r.version === ref.version &&
                r.status !== "DRAFT" &&
                r.reviewed_at,
            ),
        )
      )
        throw new AppError("Nội dung hoặc phiên bản món chưa được duyệt.", 409);
      if (
        !(await db.query("SELECT 1 FROM inventory_days WHERE day=$1", [v.day]))
          .rowCount
      )
        throw new AppError("Chốt thực nhập của ngày trước khi mở bán.", 409);
      const failures = await serviceFailures(
        db,
        [
          {
            day: v.day,
            deliveryDay: v.day,
            shift: v.meal === "LUNCH" ? "LUNCH" : "EVENING",
            servings: Math.max(
              0,
              entries[0].portions -
                Number(
                  (
                    await db.query(
                      "SELECT booked_servings FROM delivery_shifts WHERE day=$1 AND shift=$2",
                      [v.day, v.meal === "LUNCH" ? "LUNCH" : "EVENING"],
                    )
                  ).rows[0]?.booked_servings ?? 0,
                ),
            ),
            name: "Bữa",
          },
        ],
        true,
        true,
      );
      if (failures.length) throw new AppError(failures.join(" "), 409);
      await db.query(
        "UPDATE kitchen_menu_meals SET sale_status='PAUSED',version=version+1 WHERE day=$1 AND meal=$2 AND id!=$3 AND sale_status='OPEN'",
        [v.day, v.meal, id],
      );
      await db.query(
        "UPDATE kitchen_menu_meals SET sale_status='OPEN',opened_by=$2,opened_at=now(),version=version+1 WHERE id=$1",
        [id, s.user!.id],
      );
    } else if (v.action === "PAUSE" || v.action === "CLOSE")
      await db.query(
        "UPDATE kitchen_menu_meals SET sale_status=$2,version=version+1 WHERE id=$1",
        [id, v.action === "PAUSE" ? "PAUSED" : "CLOSED"],
      );
    else if (v.action === "SUBMIT")
      await db.query(
        "UPDATE kitchen_menu_meals SET content_status='PENDING',sale_status='PAUSED',version=version+1 WHERE id=$1",
        [id],
      );
    else {
      await db.query("UPDATE kitchen_menu_cycles SET data=$2 WHERE id=$1", [
        cycle.id,
        cycle.data,
      ]);
      await db.query(
        "UPDATE kitchen_menu_meals SET content_status='DRAFT',sale_status='PAUSED',recipe_refs='[]',version=version+1 WHERE id=$1",
        [id],
      );
    }
    await refreshMenuKits(db, v.day);
    await db.query(
      "INSERT INTO kitchen_audit(id,request_id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        randomUUID(),
        v.requestId,
        path,
        s.user!.id,
        id,
        before,
        { request: v },
        "Thao tác menu " + v.action,
      ],
    );
    await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
    return { ok: true };
  };
  return testDb ? execute(testDb) : transaction(execute);
}
export async function configureService(raw: unknown, s: Session, testDb?: DB) {
  const v = z
    .object({
      day: stockDay,
      shift: z.enum(["LUNCH", "EVENING"]),
      version: z.number().int(),
      capacity: z.number().int().positive().max(10000),
      capacityServings: z.number().int().positive().max(10000),
      opens: z.string().datetime({ offset: true }),
      cutoff: z.string().datetime({ offset: true }),
      prep: z.string().datetime({ offset: true }),
      handoff: z.string().datetime({ offset: true }),
      handoffEnd: z.string().datetime({ offset: true }),
    })
    .parse(raw);
  const times = [v.opens, v.cutoff, v.prep, v.handoff, v.handoffEnd].map(
    Date.parse,
  );
  if (times.some((t, i) => i > 0 && t < times[i - 1]) || times[4] === times[3])
    throw new AppError(
      "Thứ tự giờ: mở ≤ chốt ≤ chuẩn bị ≤ bàn giao < kết thúc.",
    );
  if (
    [v.cutoff, v.prep, v.handoff, v.handoffEnd].some(
      (t) =>
        new Date(Date.parse(t) + 7 * 3600000).toISOString().slice(0, 10) !==
        v.day,
    )
  )
    throw new AppError(
      "Giờ chốt, chuẩn bị và bàn giao phải thuộc đúng ngày theo giờ Việt Nam.",
    );
  const execute = async (db: DB) => {
    await requireKitchenPermission(db, s, "MANAGE");
    await lockInventory(db);
    await db.query(
      "INSERT INTO delivery_shifts(day,shift,capacity) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [v.day, v.shift, v.capacity],
    );
    const old = (
      await db.query(
        "SELECT * FROM delivery_shifts WHERE day=$1 AND shift=$2 FOR UPDATE",
        [v.day, v.shift],
      )
    ).rows[0];
    if (old.configuration_version !== v.version)
      throw new AppError("Cấu hình ca đã thay đổi.", 409);
    if (
      v.capacity < Number(old.booked) ||
      v.capacityServings < Number(old.booked_servings)
    )
      throw new AppError("Không giảm năng lực dưới các đơn đã nhận.", 409);
    await db.query(
      "UPDATE delivery_shifts SET capacity=$3,capacity_servings=$4,opens_at=$5,cutoff_at=$6,prep_at=$7,handoff_at=$8,handoff_end_at=$9,configuration_version=configuration_version+1,configured_by=$10 WHERE day=$1 AND shift=$2",
      [
        v.day,
        v.shift,
        v.capacity,
        v.capacityServings,
        v.opens,
        v.cutoff,
        v.prep,
        v.handoff,
        v.handoffEnd,
        s.user!.id,
      ],
    );
    await db.query(
      "INSERT INTO kitchen_audit(id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        "SERVICE_CONFIGURED",
        s.user!.id,
        v.day + "|" + v.shift,
        old,
        v,
        "Cấu hình ca theo quyết định bếp",
      ],
    );
    return { ok: true };
  };
  return testDb ? execute(testDb) : transaction(execute);
}
