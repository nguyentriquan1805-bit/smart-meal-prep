import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import {
  curationAction,
  curationData,
  curationWeekSchema,
  archiveCurationRecipes,
  reviewedWeekMenu,
} from "../src/lib/curation-service";
import { addDays, weekStart, today } from "../src/lib/domain";
import type { DB } from "../src/lib/db";
import type { Session } from "../src/lib/types";
import {
  addRecipesToWeek,
  searchCurationRecipes,
  curationPackageTotals,
  curationPackageGallery,
  type CuratedPackage,
} from "../src/lib/curation-types";
import {
  storePackageImage,
  packageImageType,
  MAX_PACKAGE_IMAGE_BYTES,
} from "../src/lib/package-images";
import type { Recipe } from "../src/lib/types";
import { offeredRecipes } from "../src/lib/menu-meals";

test("Package search matches partial dish codes and unaccented Vietnamese names across the whole week", () => {
  const recipes = [
    { id: "pork", name: "Thịt heo xào gừng", data: { dishCode: "M01" } },
    { id: "fish", name: "Cá basa hấp gừng", data: { dishCode: "M42" } },
  ] as Recipe[];
  assert.equal(searchCurationRecipes(recipes, "m4")[0].id, "fish");
  assert.equal(searchCurationRecipes(recipes, "ca gung")[0].id, "fish");
  assert.equal(searchCurationRecipes(recipes, "THIT HEO")[0].id, "pork");
  assert.equal(searchCurationRecipes(recipes, "không tồn tại").length, 0);
  assert.equal(searchCurationRecipes(recipes, "").length, 2);
});
test("Package gallery keeps its cover then all distinct meal photos; rejects non-raster uploads", () => {
  const recipes = Array.from({ length: 14 }, (_, index) => ({
    id: `photo-${index}`,
    name: `Món ${index}`,
    data: { image: `/images/photo-${index}.png`, price: 50000 },
  })) as Recipe[];
  const entries = recipes.map((recipe, index) => ({
    recipeId: recipe.id,
    dayIndex: Math.floor(index / 2),
    meal: index % 2 ? ("DINNER" as const) : ("LUNCH" as const),
    version: 1,
  }));
  const pack = {
    name: "Ảnh gói",
    packageImages: ["/api/package-images/cover"],
    entries,
    recipes,
    ...curationPackageTotals(entries, recipes),
  } as CuratedPackage;
  const gallery = curationPackageGallery(pack);
  assert.equal(gallery.length, 15);
  assert.equal(gallery[0].src, "/api/package-images/cover");
  assert.equal(gallery[14].alt, "Món 13");
  assert.throws(
    () =>
      packageImageType(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      ),
    /JPG, PNG/,
  );
  assert.throws(
    () => packageImageType(Buffer.alloc(MAX_PACKAGE_IMAGE_BYTES + 1)),
    /2 MB/,
  );
});

test("Select all preserves selections, avoids duplicates and never exceeds 42 dishes or 3 per meal", () => {
  const recipes = Array.from({ length: 50 }, (_, index) => ({
    id: `bulk-${index}`,
    data: { scheduledSlot: { dayIndex: 0, meal: "LUNCH" } },
  })) as Recipe[];
  const initial = [
    { recipeId: "bulk-0", dayIndex: 4, meal: "DINNER" as const },
  ];
  const selected = addRecipesToWeek(initial, recipes);
  assert.equal(selected.length, 42);
  assert.equal(new Set(selected.map((entry) => entry.recipeId)).size, 42);
  assert.deepEqual(selected[0], initial[0]);
  for (let day = 0; day < 7; day++)
    for (const meal of ["LUNCH", "DINNER"]) {
      assert.equal(
        selected.filter(
          (entry) => entry.dayIndex === day && entry.meal === meal,
        ).length,
        3,
      );
    }
  assert.deepEqual(addRecipesToWeek(selected, recipes), selected);
  assert.equal(initial.length, 1);
  assert.equal(addRecipesToWeek([], recipes.slice(2, 5)).length, 3);
});
test("Manual weekly curation: 42 unique dishes, fixed slots, server prices, human approval, revisions and archive preserve orders", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE TABLE users(id text PRIMARY KEY,role text,kitchen_permissions text[]);INSERT INTO users VALUES('chef','KITCHEN',ARRAY['MANAGE']);
 CREATE TABLE inventory_state(id integer PRIMARY KEY);INSERT INTO inventory_state VALUES(1);
 CREATE TABLE ingredients(id text PRIMARY KEY,archived_at timestamptz);
 CREATE TABLE recipes(id text PRIMARY KEY,name text,status text,version integer DEFAULT 1,data jsonb,reviewed_by text,reviewed_at timestamptz);
 CREATE TABLE meal_kits(id text,active boolean,data jsonb);
 CREATE TABLE kitchen_menu_cycles(id text PRIMARY KEY,start_day text,status text,data jsonb,created_by text);
 CREATE TABLE kitchen_menu_meals(id text,day text,meal text,cycle_id text,content_status text,sale_status text,version integer,recipe_refs jsonb);
 CREATE TABLE kitchen_audit(id text,kind text,actor text,entity text,before_data jsonb,after_data jsonb,reason text);
 CREATE TABLE orders(id text,snapshot jsonb);INSERT INTO orders VALUES('historical','{"title":"Old order"}');`);
    await pg.exec(
      await readFile("db/migrations/021_manual_weekly_curation.sql", "utf8"),
    );
    await pg.exec(
      await readFile("db/migrations/022_weekly_menu_publication.sql", "utf8"),
    );
    await pg.exec(
      await readFile("db/migrations/023_weekly_package_images.sql", "utf8"),
    );
    const db = {
      query: async (sql: string, args: unknown[] = []) => {
        const result = await pg.query(sql, args);
        return { rows: result.rows, rowCount: result.rows.length };
      },
    } as unknown as DB;
    const staff: Session = {
      hash: "isolated",
      user: {
        id: "chef",
        name: "Chef QA",
        email: "qa@example.test",
        role: "KITCHEN",
      },
    };
    const start = weekStart(today());
    const photo = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZaoAAAAASUVORK5CYII=",
      "base64",
    );
    const upload = await storePackageImage(photo, "Ảnh riêng.png", staff, db);
    assert.equal(
      (await db.query("SELECT content_type FROM kitchen_package_images"))
        .rows[0].content_type,
      "image/png",
    );
    await assert.rejects(
      () =>
        storePackageImage(
          photo,
          "Không có quyền.png",
          { ...staff, user: { ...staff.user!, role: "CUSTOMER" } },
          db,
        ),
      /Chỉ nhân viên bếp/,
    );
    const entries = Array.from({ length: 42 }, (_, i) => ({
      recipeId: "r" + i,
      dayIndex: Math.floor(i / 6),
      meal: (i % 6 < 3 ? "LUNCH" : "DINNER") as "LUNCH" | "DINNER",
    }));
    for (let i = 0; i < 42; i++)
      await db.query(
        "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,'APPROVED',$3,'chef',now())",
        [
          "r" + i,
          "QA dish " + i,
          JSON.stringify({
            price: 10000 + i * 100,
            image: "/images/kit-open.png",
            parts: [],
            tags: [],
          }),
        ],
      );
    assert.equal(
      curationWeekSchema.safeParse({
        weekStart: start,
        revision: 0,
        entries: [entries[0], entries[0]],
      }).success,
      false,
    );
    await curationAction(
      "kitchen/curation-week",
      { weekStart: start, revision: 0, entries },
      staff,
      db,
    );
    await assert.rejects(
      () =>
        curationAction(
          "kitchen/curation-week",
          { weekStart: start, revision: 0, entries },
          staff,
          db,
        ),
      /đã được người khác/,
    );
    assert.equal(
      (await reviewedWeekMenu(db)).length,
      0,
      "Saving a draft must not publish it",
    );
    await assert.rejects(
      () =>
        curationAction(
          "kitchen/curation-week-review",
          { weekStart: start, revision: 1, confirmed: false },
          staff,
          db,
        ),
      /Xác nhận/,
    );
    await curationAction(
      "kitchen/curation-week-review",
      { weekStart: start, revision: 1, confirmed: true },
      staff,
      db,
    );
    const preview = await reviewedWeekMenu(db);
    assert.equal(
      preview.length,
      42,
      "Reviewed week must be visible without stock or opening sales",
    );
    assert.ok(
      preview.every(
        (recipe) =>
          recipe.data.menuState === "PREVIEW" && recipe.status === "APPROVED",
      ),
    );
    assert.equal(
      (await offeredRecipes(db)).length,
      0,
      "Visible previews are not sellable offers",
    );
    assert.equal(
      (await db.query("SELECT count(*) count FROM kitchen_menu_meals")).rows[0]
        .count,
      0,
      "Publishing must not open any meal for sale",
    );
    assert.equal(
      (await reviewedWeekMenu(db, addDays(start, 7))).length,
      0,
      "Do not show a different week",
    );
    await curationAction(
      "kitchen/curation-week",
      { weekStart: start, revision: 2, entries },
      staff,
      db,
    );
    assert.equal(
      (await reviewedWeekMenu(db)).length,
      0,
      "Resaving menu invalidates its review",
    );
    await curationAction(
      "kitchen/curation-week-review",
      { weekStart: start, revision: 3, confirmed: true },
      staff,
      db,
    );
    const basePackageEntries = entries.filter((_, i) => i % 3 === 0);
    const packageEntries = [
      ...basePackageEntries.slice(2),
      ...basePackageEntries.slice(0, 2),
    ].map((entry, index) => ({
      ...entry,
      dayIndex: Math.floor(index / 2),
      meal: index % 2 ? ("DINNER" as const) : ("LUNCH" as const),
    }));
    const created = (await curationAction(
      "kitchen/curation-package",
      {
        weekStart: start,
        name: "QA fixed package",
        description: "Test data only",
        active: true,
        entries: packageEntries,
        packageImages: [upload.url],
        price: 1,
      },
      staff,
      db,
    )) as { id: string };
    const result = await curationData(db, true);
    assert.equal(result.packages.length, 1);
    assert.equal(result.packages[0].dailyPrices[0].price, 21500);
    assert.deepEqual(result.packages[0].packageImages, [upload.url]);
    assert.equal(result.packages[0].images[0], upload.url);
    assert.equal(
      result.packages[0].entries[0].recipeId,
      "r6",
      "A package may use a different day's recipe from the 42 saved dishes",
    );
    await assert.rejects(
      () =>
        curationAction(
          "kitchen/curation-package",
          {
            weekStart: start,
            name: "Món ngoài tuần",
            description: "Test",
            active: false,
            entries: [{ recipeId: "not-in-week", dayIndex: 0, meal: "LUNCH" }],
          },
          staff,
          db,
        ),
      /toàn bộ danh sách tuần/,
    );
    assert.notEqual(result.packages[0].price, 1);
    await db.query(
      "UPDATE recipes SET version=2,status='DRAFT',reviewed_at=NULL WHERE id='r0'",
    );
    assert.equal((await curationData(db, true)).packages.length, 0);
    assert.equal(
      (await reviewedWeekMenu(db)).length,
      0,
      "Edited recipe version invalidates the visible week",
    );
    await assert.rejects(
      () =>
        curationAction(
          "kitchen/curation-package",
          {
            id: created.id,
            revision: 1,
            weekStart: start,
            name: "QA fixed package",
            description: "Test data",
            active: true,
            entries: packageEntries,
          },
          staff,
          db,
        ),
      /công thức đã được bếp duyệt/,
    );
    await archiveCurationRecipes(staff, [{ id: "r0", version: 2 }], false, db);
    assert.equal(
      (
        await db.query(
          "SELECT count(*) count FROM orders WHERE id='historical'",
        )
      ).rows[0].count,
      1,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*) count FROM recipes WHERE archived_at IS NULL",
        )
      ).rows[0].count,
      41,
    );
    assert.equal((await curationData(db)).weeks[0].entries.length, 41);
    assert.equal((await curationData(db)).packages[0].active, false);
    const denied: Session = {
      ...staff,
      user: { ...staff.user!, role: "CUSTOMER" },
    };
    await assert.rejects(
      () =>
        curationAction(
          "kitchen/curation-week",
          { weekStart: start, revision: 2, entries: [] },
          denied,
          db,
        ),
      /Chỉ nhân viên bếp/,
    );
  } finally {
    await pg.close();
  }
});
