import { Pool } from "pg";
import { today, weekStart } from "../../src/lib/domain";
import { defaultKitchenConstraints } from "../../src/lib/weekly-menu";
import { refreshMenuKits } from "../../src/lib/menu-meals";
// Never runs against the user's database. Fresh IDs keep last-serving tests
// independent of previous orders and preserve all test history.
export async function slotFixture(quantity = 10000, day = today()) {
  if (!process.env.DATABASE_URL?.includes(":54330/"))
    throw new Error("Isolated QA database required");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const tag = "qa-slot-" + crypto.randomUUID().slice(0, 8),
    fresh = tag + "-food",
    pantry = tag + "-spice";
  for (const [id, name, mode] of [
    [fresh, "Rau QA " + tag, "DAILY"],
    [pantry, "Gia vị QA " + tag, "PANTRY"],
  ]) {
    await db.query(
      "INSERT INTO ingredients(id,name,unit,kcal_100,step,source,inventory_mode,dietary_class,weight_basis) VALUES($1,$2,'g',100,5,'Fixture QA, không phải dữ liệu bếp thật',$3,'PLANT','RAW')",
      [id, name, mode],
    );
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,planned,received) VALUES($1,$2,10000,$3)",
      [day, id, id === fresh ? quantity : 1000],
    );
  }
  const recipeIds = [1, 2, 3].map((i) => tag + "-r" + i);
  for (let i = 0; i < 3; i++)
    await db.query(
      "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,'APPROVED',$3,'demo-kitchen',now())",
      [
        recipeIds[i],
        "Món riêng QA " + (i + 1) + " " + tag,
        {
          image: "/images/kit-open.png",
          description: "Fixture QA",
          price: 30000 + i * 1000,
          minutes: 20,
          difficulty: "EASY",
          tools: ["Nồi"],
          tags: ["QA"],
          openDays: [],
          menuOrigin: "CHEF",
          parts: [
            {
              ingredientId: fresh,
              quantity: 100,
              min: 100,
              max: 100,
              prep: "Rửa sạch",
            },
            {
              ingredientId: pantry,
              quantity: 5,
              min: 5,
              max: 5,
              prep: "Gói riêng",
              packet: "A",
            },
          ],
          steps: [
            "Chuẩn bị nguyên liệu.",
            "Nấu chín nguyên liệu.",
            "Chia đúng số phần.",
          ],
        },
      ],
    );
  const booked = (
    await db.query(
      "SELECT shift,booked_servings FROM delivery_shifts WHERE day=$1",
      [day],
    )
  ).rows;
  const entries = ["LUNCH", "DINNER"].flatMap((meal) =>
    recipeIds.map((recipeId, i) => ({
      day,
      meal,
      recipeId,
      option: i + 1,
      portions:
        Number(
          booked.find(
            (s) => s.shift === (meal === "LUNCH" ? "LUNCH" : "EVENING"),
          )?.booked_servings ?? 0,
        ) + Math.max(1, Math.floor((quantity || 10000) / 100)),
    })),
  );
  await db.query(
    "INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by) VALUES($1,$2,$3,'demo-kitchen')",
    [
      tag,
      weekStart(day),
      {
        version: 2,
        entries,
        optionsPerMeal: 3,
        constraints: defaultKitchenConstraints,
        aiStatus: "Fixture QA",
      },
    ],
  );
  for (const meal of ["LUNCH", "DINNER"]) {
    await db.query(
      "UPDATE kitchen_menu_meals SET content_status='NEEDS_REVIEW',sale_status='PAUSED' WHERE day=$1 AND meal=$2",
      [day, meal],
    );
    await db.query(
      "INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal,content_status,sale_status,recipe_refs,approved_by,approved_at,opened_by,opened_at) VALUES($1,$2,$3,$4,'APPROVED','OPEN',$5,'demo-kitchen',now(),'demo-kitchen',now())",
      [
        tag + "-" + day + "-" + meal,
        tag,
        day,
        meal,
        JSON.stringify(
          entries
            .filter((e) => e.meal === meal)
            .map((e) => ({ ...e, version: 1, menuOrigin: "CHEF" })),
        ),
      ],
    );
    const shift = meal === "LUNCH" ? "LUNCH" : "EVENING";
    await db.query(
      "INSERT INTO delivery_shifts(day,shift,capacity,capacity_servings,opens_at,cutoff_at,prep_at,handoff_at,handoff_end_at) VALUES($1,$2,10000,10000,$3,$4,$5,$6,$7) ON CONFLICT(day,shift) DO UPDATE SET capacity=10000,capacity_servings=10000,opens_at=$3,cutoff_at=$4,prep_at=$5,handoff_at=$6,handoff_end_at=$7,configuration_version=delivery_shifts.configuration_version+1",
      [
        day,
        shift,
        day + "T00:00:00+07:00",
        day + "T23:58:00+07:00",
        day + "T23:58:30+07:00",
        day + "T23:59:00+07:00",
        day + "T23:59:59+07:00",
      ],
    );
  }
  if (day <= today())
    await db.query(
      "INSERT INTO inventory_days(day,confirmed_by) VALUES($1,'demo-kitchen') ON CONFLICT DO NOTHING",
      [day],
    );
  await refreshMenuKits(db, day);
  return {
    db,
    day,
    tag,
    fresh,
    pantry,
    recipeIds,
    kitId: "menu-" + day + "-LUNCH",
    dayKitId: "menu-" + day + "-DAY",
    offerId: (i: number, meal = "LUNCH") =>
      "offer-" + tag + "-" + day + "-" + meal + "-" + i,
    close: () => db.end(),
  };
}
