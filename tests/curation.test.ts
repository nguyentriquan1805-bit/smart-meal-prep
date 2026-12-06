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
import {
  availability,
  standardQuote,
  publicCatalog,
  cartQuote,
  refreshQuote,
} from "../src/lib/service";
import { calculateMeal } from "../src/lib/domain";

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
  assert.match(gallery[14].alt, /Chủ nhật · Tối — Món 13/);
  const repeated = {
    ...pack,
    entries: pack.entries.map((entry) => ({
      ...entry,
      recipeId: recipes[0].id,
    })),
  };
  assert.equal(
    curationPackageGallery(repeated).length,
    15,
    "Keep all 14 meal photos even when recipes repeat",
  );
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
test("Manual weekly curation: 42 unique dishes, fixed slots, server prices, human approval, revisions and archive preserve orders", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-04T08:00:00+07:00") });
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE TABLE users(id text PRIMARY KEY,role text,kitchen_permissions text[]);INSERT INTO users VALUES('chef','KITCHEN',ARRAY['MANAGE']);
 CREATE TABLE inventory_state(id integer PRIMARY KEY);INSERT INTO inventory_state VALUES(1);
 CREATE TABLE ingredients(id text PRIMARY KEY,archived_at timestamptz,name text,unit text,kcal_100 numeric,step numeric,allergens text[],constituents text[],data_status text,source text);
 CREATE TABLE recipes(id text PRIMARY KEY,name text,status text,version integer DEFAULT 1,data jsonb,reviewed_by text,reviewed_at timestamptz);
 CREATE TABLE meal_kits(id text PRIMARY KEY,name text,active boolean,data jsonb);
 CREATE TABLE kitchen_menu_cycles(id text PRIMARY KEY,start_day text,status text,data jsonb,created_by text);
 CREATE TABLE kitchen_menu_meals(id text PRIMARY KEY,day text,meal text,cycle_id text,content_status text,sale_status text,version integer DEFAULT 1,recipe_refs jsonb,approved_by text,approved_at timestamptz,opened_by text,opened_at timestamptz);
 CREATE TABLE delivery_shifts(day text,shift text,capacity integer DEFAULT 40,booked integer DEFAULT 0,capacity_servings integer,booked_servings integer DEFAULT 0,PRIMARY KEY(day,shift));
 CREATE TABLE kitchen_menu_days(cycle_id text,day text);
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
    await pg.exec(
      await readFile("db/migrations/024_direct_menu_sales.sql", "utf8"),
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
      "One click must display and open the week without stock",
    );
    assert.ok(
      preview.every(
        (recipe) =>
          recipe.data.menuState === "OPEN" &&
          recipe.status === "SELLING" &&
          recipe.data.directSale,
      ),
    );
    assert.equal(
      (await offeredRecipes(db)).length,
      42,
      "All displayed recipes are immediately sellable offers",
    );
    assert.equal(
      (await db.query("SELECT count(*) count FROM kitchen_menu_meals")).rows[0]
        .count,
      14,
      "The same click opens both meals for all seven days",
    );
    const liveDay = today();
    const offers = await offeredRecipes(db);
    const lunchOffer = offers.find(
      (recipe) =>
        recipe.data.menuSlot?.day === liveDay &&
        recipe.data.menuSlot.meal === "LUNCH",
    )!;
    const meal = calculateMeal(lunchOffer, [], 1, {
      day: liveDay,
      meal: "LUNCH",
    });
    assert.deepEqual(
      await availability(db, [meal]),
      [],
      "No stock tables or service configuration needed for direct sales",
    );
    await db.query(
      "UPDATE delivery_shifts SET capacity=0,booked=10,capacity_servings=1,booked_servings=10",
    );
    assert.match((await availability(db, [meal])).join(" "), /ca giao đã hết chỗ/);
    await db.query("UPDATE delivery_shifts SET capacity=80,booked=0,capacity_servings=80,booked_servings=0");
    const quote = await standardQuote(
      {
        kitId: `menu-${liveDay}-LUNCH`,
        servings: 1,
        startDay: liveDay,
        selections: [lunchOffer.id],
      },
      db,
    );
    assert.equal(quote.meals.length, 1);
    assert.deepEqual(await availability(db, quote.meals), []);
    const secondOffer =
      offers.find(
        (recipe) =>
          recipe.id !== lunchOffer.id &&
          (recipe.data.menuSlot?.day ?? "") >= liveDay,
      ) ?? lunchOffer;
    const cart = await cartQuote(
      [
        { recipeId: lunchOffer.id, quantity: 3 },
        { recipeId: secondOffer.id, quantity: 1 },
      ],
      db,
    );
    assert.equal(
      cart.meals.length,
      3,
      "Three portions split into a two-person kit and one-person kit, without losing other dishes",
    );
    assert.equal(
      cart.meals.reduce((sum, meal) => sum + meal.servings, 0),
      4,
    );
    assert.equal(
      cart.subtotal,
      lunchOffer.data.price * 3 + secondOffer.data.price,
    );
    assert.equal(new Set(cart.meals.map((meal) => meal.id)).size, 3);
    assert.deepEqual(await availability(db, cart.meals), []);
    assert.equal((await refreshQuote(cart, db)).total, cart.total);
    await assert.rejects(() =>
      cartQuote([{ recipeId: lunchOffer.id, quantity: 0 }], db),
    );
    await assert.rejects(
      () => cartQuote([{ recipeId: "not-a-live-offer", quantity: 1 }], db),
      /ngừng bán/,
    );
    await db.query(
      "INSERT INTO ingredients VALUES('archived-rice',now(),'Rice','g',130,1,ARRAY[]::text[],ARRAY[]::text[],'VERIFIED','QA')",
    );
    const originalId = lunchOffer.data.sourceRecipeId!;
    const archivedPart = [
      {
        ingredientId: "archived-rice",
        quantity: 100,
        min: 100,
        max: 100,
        prep: "Cook",
      },
    ];
    await db.query(
      "UPDATE recipes SET data=jsonb_set(data,'{parts}',$2::jsonb) WHERE id=$1",
      [originalId, JSON.stringify(archivedPart)],
    );
    const archivedQuote = await standardQuote(
      {
        kitId: `menu-${liveDay}-LUNCH`,
        servings: 1,
        startDay: liveDay,
        selections: [lunchOffer.id],
      },
      db,
    );
    assert.equal(
      archivedQuote.meals[0].parts[0].name,
      "Rice",
      "Archived ingredient metadata remains usable without stock gates",
    );
    assert.equal(archivedQuote.meals[0].kcal, 130);
    await db.query(
      "UPDATE recipes SET data=jsonb_set(data,'{parts}',$2::jsonb) WHERE id=$1",
      [
        originalId,
        JSON.stringify([
          { ...archivedPart[0], ingredientId: "deleted-ingredient" },
        ]),
      ],
    );
    const intactCatalog = await publicCatalog(db);
    assert.equal(
      intactCatalog.recipes.length,
      41,
      "A missing ingredient isolates one broken offer, not the whole public catalog",
    );
    assert.ok(
      !intactCatalog.menuRecipes.some((recipe) => recipe.id === lunchOffer.id),
    );
    const intactKit = intactCatalog.kits.find(
      (kit) => kit.id === `menu-${liveDay}-LUNCH`,
    )!;
    assert.ok(
      intactKit,
      "Valid alternatives remain purchasable when the default recipe is invalid",
    );
    assert.ok(!intactKit.data.recipeOptions?.flat().includes(lunchOffer.id));
    await assert.rejects(
      () =>
        standardQuote(
          {
            kitId: intactKit.id,
            servings: 1,
            startDay: liveDay,
            selections: [lunchOffer.id],
          },
          db,
        ),
      /Món đổi không thuộc/,
    );
    const validQuote = await standardQuote(
      { kitId: intactKit.id, servings: 1, startDay: liveDay },
      db,
    );
    assert.equal(validQuote.meals.length, 1);
    assert.deepEqual(await availability(db, validQuote.meals), []);
    await db.query(
      "UPDATE recipes SET data=jsonb_set(data,'{parts}','[]'::jsonb) WHERE id=$1",
      [originalId],
    );
    assert.equal(
      (await offeredRecipes(db)).length,
      42,
      "Stock does not determine which approved recipes are open for sale",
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
    const currentWeek = (await curationData(db)).weeks[0];
    await db.query(
      "UPDATE recipes SET status='DRAFT',reviewed_by=NULL,reviewed_at=NULL WHERE id='r1'",
    );
    await curationAction(
      "kitchen/curation-week-review",
      { weekStart: start, revision: currentWeek.revision, confirmed: true },
      staff,
      db,
    );
    assert.equal(
      (await offeredRecipes(db)).length,
      41,
      "Partial weeks can open and the same click approves recipes without a separate review step",
    );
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
    const nextWeek = addDays(start, 7);
    const nextEntries = entries.map((entry) => ({ ...entry, recipeId: "next-" + entry.recipeId }));
    await db.query("INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) SELECT 'next-'||id,'Next '||name,'DRAFT',data,NULL,NULL FROM recipes WHERE id LIKE 'r%'");
    await curationAction("kitchen/curation-week", { weekStart: nextWeek, revision: 0, entries: nextEntries }, staff, db);
    t.mock.timers.setTime(Date.parse("2026-12-05T10:00:00+07:00"));
    assert.equal((await reviewedWeekMenu(db, nextWeek)).length, 0);
    await assert.rejects(curationAction("kitchen/curation-package", {
      weekStart: nextWeek, name: "Wrong week", description: "QA", active: false, entries: packageEntries,
    }, staff, db), /toàn bộ danh sách tuần/);
    await curationAction("kitchen/curation-week-review", { weekStart: nextWeek, revision: 1, confirmed: true }, staff, db);
    const nextMenu = await reviewedWeekMenu(db, nextWeek);
    assert.equal(nextMenu.length, 42);
    assert.ok(nextMenu.every((recipe) => recipe.data.sourceRecipeId?.startsWith("next-")));
    assert.equal((await curationData(db, true)).packages.filter((pack) => pack.week_start === nextWeek).length, 0);
    const nextPack = await curationAction("kitchen/curation-package", {
      weekStart: nextWeek, name: "Next-week package", description: "QA", active: true,
      entries: packageEntries.map((entry) => ({ ...entry, recipeId: "next-" + entry.recipeId })),
    }, staff, db) as { id: string };
    assert.equal((await curationData(db, true)).packages.some((pack) => pack.id === nextPack.id), true);
    const nextQuote = await cartQuote({ weeklyPacks: [{
      id: nextPack.id, packId: nextPack.id, weekStart: nextWeek, revision: 1, servings: 1, dayIndices: [0],
    }] }, db);
    assert.ok(nextQuote.meals.every((meal) => meal.appliedWeek === nextWeek));
    t.mock.timers.setTime(Date.parse("2026-12-06T18:00:00+07:00"));
    await assert.rejects(refreshQuote(cart, db), /đã hết thời gian đặt hàng/);
    assert.deepEqual(await availability(db, nextQuote.meals), []);
    await curationAction("kitchen/curation-week", { weekStart: nextWeek, revision: 2, entries: nextEntries }, staff, db);
    assert.equal((await reviewedWeekMenu(db, nextWeek)).length, 0);
    assert.equal((await curationData(db, true)).packages.some((pack) => pack.id === nextPack.id), false);
    await assert.rejects(refreshQuote(nextQuote, db), /ngừng phục vụ/);

    // Copying from archived `start` rejects because its recipes were retired earlier
    await assert.rejects(
      () => curationAction("kitchen/curation-packages-copy-next", { weekStart: start }, staff, db),
      /đã ngừng phục vụ/,
    );
    // Re-publish nextWeek and copy nextPack -> weekAfterNext (empty week gets selection + published packages)
    await curationAction("kitchen/curation-week-review", { weekStart: nextWeek, revision: 3, confirmed: true }, staff, db);
    await curationAction("kitchen/curation-package", {
      id: nextPack.id, revision: 2, weekStart: nextWeek, name: "Next-week package", description: "QA", active: true,
      entries: packageEntries.map((entry) => ({ ...entry, recipeId: "next-" + entry.recipeId })),
    }, staff, db);
    const weekAfterNext = addDays(nextWeek, 7);
    const copyRes = await curationAction("kitchen/curation-packages-copy-next", { weekStart: nextWeek }, staff, db) as {
      targetWeek: string;
      copiedCount: number;
    };
    assert.equal(copyRes.targetWeek, weekAfterNext);
    assert.equal(copyRes.copiedCount, 1);
    const kitchenAfterNextPacks = (await curationData(db, false)).packages.filter(
      (p) => p.week_start === weekAfterNext,
    );
    assert.equal(kitchenAfterNextPacks.length, 1);
    assert.equal(kitchenAfterNextPacks[0].name, "Next-week package");
    assert.equal(kitchenAfterNextPacks[0].active, true);
    assert.equal(kitchenAfterNextPacks[0].needsReview, false);
    // Idempotent second copy must not duplicate packages
    await curationAction("kitchen/curation-packages-copy-next", { weekStart: nextWeek }, staff, db);
    assert.equal(
      (await curationData(db, false)).packages.filter((p) => p.week_start === weekAfterNext).length,
      1,
    );
    // Once Monday 2026-12-07 arrives, public catalog exposes weekAfterNext (2026-12-14)
    t.mock.timers.setTime(Date.parse("2026-12-07T10:00:00+07:00"));
    assert.equal(
      (await curationData(db, true)).packages.filter((p) => p.week_start === weekAfterNext).length,
      1,
    );
    // Reject if target week already has a different curated recipe set missing package dishes
    const weekPlus2 = addDays(weekAfterNext, 7);
    await db.query("INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) SELECT 'alt-'||id,'Alt '||name,'APPROVED',data,'bep',now() FROM recipes WHERE id LIKE 'next-%'");
    await curationAction("kitchen/curation-week", {
      weekStart: weekPlus2,
      revision: 0,
      entries: entries.map((entry) => ({ ...entry, recipeId: "alt-next-" + entry.recipeId })),
    }, staff, db);
    await assert.rejects(
      () => curationAction("kitchen/curation-packages-copy-next", { weekStart: weekAfterNext }, staff, db),
      /thiếu món có trong gói/,
    );
  } finally {
    await pg.close();
  }
});
