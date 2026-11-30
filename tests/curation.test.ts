import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import {
  curationAction,
  curationData,
  curationWeekSchema,
  archiveCurationRecipes,
} from "../src/lib/curation-service";
import { weekStart, today } from "../src/lib/domain";
import type { DB } from "../src/lib/db";
import type { Session } from "../src/lib/types";
test("Manual weekly curation: 42 unique dishes, fixed slots, server prices, human approval, revisions and archive preserve orders", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE TABLE users(id text PRIMARY KEY,role text,kitchen_permissions text[]);INSERT INTO users VALUES('chef','KITCHEN',ARRAY['MANAGE']);
 CREATE TABLE inventory_state(id integer PRIMARY KEY);INSERT INTO inventory_state VALUES(1);
 CREATE TABLE recipes(id text PRIMARY KEY,name text,status text,version integer DEFAULT 1,data jsonb,reviewed_by text,reviewed_at timestamptz);
 CREATE TABLE meal_kits(id text,active boolean,data jsonb);
 CREATE TABLE kitchen_menu_cycles(id text PRIMARY KEY,start_day text,status text,data jsonb,created_by text);
 CREATE TABLE kitchen_menu_meals(cycle_id text,content_status text,sale_status text,version integer,recipe_refs jsonb);
 CREATE TABLE kitchen_audit(id text,kind text,actor text,entity text,before_data jsonb,after_data jsonb,reason text);
 CREATE TABLE orders(id text,snapshot jsonb);INSERT INTO orders VALUES('historical','{"title":"Old order"}');`);
    await pg.exec(
      await readFile("db/migrations/021_manual_weekly_curation.sql", "utf8"),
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
    const packageEntries = entries.filter((_, i) => i % 3 === 0);
    const created = (await curationAction(
      "kitchen/curation-package",
      {
        weekStart: start,
        name: "QA fixed package",
        description: "Test data only",
        active: true,
        entries: packageEntries,
        price: 1,
      },
      staff,
      db,
    )) as { id: string };
    let result = await curationData(db, true);
    assert.equal(result.packages.length, 1);
    assert.equal(result.packages[0].dailyPrices[0].price, 20300);
    assert.notEqual(result.packages[0].price, 1);
    await db.query(
      "UPDATE recipes SET version=2,status='DRAFT',reviewed_at=NULL WHERE id='r0'",
    );
    assert.equal((await curationData(db, true)).packages.length, 0);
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
