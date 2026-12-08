import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { DB } from "../src/lib/db";
import {
  getMenuNotificationStats,
  sendMenuLaunchNotifications,
  subscribeMenuNotification,
} from "../src/lib/menu-notifications";

async function createMenuNotificationTestDb() {
  const pg = new PGlite();
  await pg.exec(`
    CREATE TABLE users (
      id text PRIMARY KEY,
      email text UNIQUE NOT NULL,
      name text NOT NULL
    );
    CREATE TABLE recipes (
      id text PRIMARY KEY,
      name text NOT NULL,
      status text NOT NULL DEFAULT 'SELLING',
      version integer NOT NULL DEFAULT 1,
      archived_at timestamptz NULL,
      reviewed_at timestamptz NULL,
      reviewed_by text NULL,
      data jsonb NOT NULL
    );
    CREATE TABLE kitchen_weekly_selections (
      week_start text PRIMARY KEY,
      entries jsonb NOT NULL,
      direct_sale boolean NOT NULL DEFAULT false,
      reviewed_at timestamptz NULL,
      reviewed_by text NULL,
      revision integer NOT NULL DEFAULT 0,
      updated_by text NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE kitchen_weekly_packages (
      id text PRIMARY KEY,
      week_start text NOT NULL,
      name text NOT NULL,
      description text NOT NULL DEFAULT '',
      entries jsonb NOT NULL,
      active boolean NOT NULL DEFAULT true,
      revision integer NOT NULL DEFAULT 0,
      updated_by text NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      images jsonb NOT NULL DEFAULT '[]'::jsonb
    );
  `);
  const migration = await readFile("db/migrations/035_menu_notifications.sql", "utf8");
  await pg.exec(migration);
  return pg as unknown as DB;
}

test("Menu notification subscriptions store emails, compose via AI, and mark SENT when delivered", async () => {
  const db = await createMenuNotificationTestDb();
  const week = "2026-12-14";

  const sub1 = await subscribeMenuNotification("Khach1@Example.com", week, null, db);
  assert.equal(sub1.ok, true);
  assert.equal(sub1.email, "khach1@example.com");

  const subDup = await subscribeMenuNotification("khach1@example.com", week, null, db);
  assert.equal(subDup.alreadySent, false);

  const statsBefore = await getMenuNotificationStats(week, db);
  assert.equal(statsBefore.pendingCount, 1);
  assert.equal(statsBefore.sentCount, 0);

  const delivered: { to: string; subject: string; text: string; html: string }[] = [];
  let aiTask = "";
  const result = await sendMenuLaunchNotifications(week, db, {
    aiCall: async (task) => {
      aiTask = task;
      return {
        status: "Gợi ý bằng AI API",
        value: {
          subject: "Thực đơn tuần 14/12 đã mở đặt trên À Point!",
          greeting: "Chào bạn,",
          intro: "Bếp À Point đã hoàn tất thực đơn tuần mới và sẵn sàng nhận đơn từ hôm nay.",
          highlights: ["Gà nướng mật ong", "Cá hồi áp chảo sốt chanh dây"],
          closing: "Đặt sớm để giữ khung giờ giao thuận tiện nhé!",
          ctaLabel: "Xem thực đơn ngay",
        },
      };
    },
    sendEmail: async (to, subject, text, html) => {
      delivered.push({ to, subject, text, html });
    },
  });

  assert.equal(aiTask, "menu_launch_email");
  assert.equal(result.sent, 1);
  assert.equal(result.failed, 0);
  assert.equal(result.aiUsed, true);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].to, "khach1@example.com");
  assert.match(delivered[0].subject, /14\/12/);
  assert.match(delivered[0].html, /Gà nướng mật ong/);

  const statsAfter = await getMenuNotificationStats(week, db);
  assert.equal(statsAfter.pendingCount, 0);
  assert.equal(statsAfter.sentCount, 1);

  const subAfterSent = await subscribeMenuNotification("khach1@example.com", week, null, db);
  assert.equal(subAfterSent.alreadySent, true);
});

test("Menu notification fallback composes Vietnamese copy when AI returns null", async () => {
  const db = await createMenuNotificationTestDb();
  const week = "2026-12-21";
  await subscribeMenuNotification("khach2@example.com", week, null, db);

  const sentTo: string[] = [];
  const res = await sendMenuLaunchNotifications(week, db, {
    aiCall: async () => ({
      status: "Gợi ý theo tiêu chí · AI API chưa cấu hình",
      value: null,
    }),
    sendEmail: async (to, subject, text) => {
      sentTo.push(to);
      assert.match(subject, /21\/12/);
      assert.match(text, /À Point/);
    },
  });

  assert.equal(res.sent, 1);
  assert.equal(res.aiUsed, false);
  assert.deepEqual(sentTo, ["khach2@example.com"]);
});
