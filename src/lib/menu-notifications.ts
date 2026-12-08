import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { z } from "zod";
import { callAI } from "./ai";
import { curationData, reviewedWeekMenu } from "./curation-service";
import { pool, type DB } from "./db";
import { AppError } from "./errors";
import { packWeekLabel } from "./weekly-packs";

const weekSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tuần không hợp lệ.");
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Vui lòng nhập địa chỉ email hợp lệ.")
  .max(180);

const menuEmailOutputSchema = z.object({
  subject: z.string().trim().min(5).max(140),
  greeting: z.string().trim().min(3).max(160),
  intro: z.string().trim().min(10).max(500),
  highlights: z.array(z.string().trim().min(2).max(140)).min(1).max(6),
  closing: z.string().trim().min(5).max(240),
  ctaLabel: z.string().trim().min(3).max(60),
});

const MENU_EMAIL_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "greeting", "intro", "highlights", "closing", "ctaLabel"],
  properties: {
    subject: { type: "string" },
    greeting: { type: "string" },
    intro: { type: "string" },
    highlights: { type: "array", items: { type: "string" } },
    closing: { type: "string" },
    ctaLabel: { type: "string" },
  },
};

export function isMailTransportConfigured() {
  if (process.env.RESEND_API_KEY) return true;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const host =
    process.env.SMTP_HOST ||
    (user?.toLowerCase().endsWith("@gmail.com") ? "smtp.gmail.com" : "");
  return Boolean(host && user && pass);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function subscribeMenuNotification(
  rawEmail: unknown,
  rawWeekStart: unknown,
  userId?: string | null,
  db: DB = pool,
) {
  const email = emailSchema.parse(rawEmail);
  const weekStart = weekSchema.parse(rawWeekStart);
  const existing = await db.query(
    "SELECT id, status FROM menu_notifications WHERE email=$1 AND week_start=$2",
    [email, weekStart],
  );
  if (existing.rowCount) {
    const row = existing.rows[0] as { id: string; status: string };
    if (row.status === "SENT") {
      return {
        ok: true,
        alreadySent: true,
        weekStart,
        email,
        message: `Email ${email} đã nhận thông báo mở menu tuần ${packWeekLabel(weekStart)} rồi.`,
      };
    }
    await db.query(
      "UPDATE menu_notifications SET status='PENDING', error=NULL, user_id=COALESCE($3, user_id) WHERE id=$1 AND week_start=$2",
      [row.id, weekStart, userId ?? null],
    );
  } else {
    await db.query(
      "INSERT INTO menu_notifications(id, email, week_start, user_id, status) VALUES($1,$2,$3,$4,'PENDING')",
      [randomUUID(), email, weekStart, userId ?? null],
    );
  }
  return {
    ok: true,
    alreadySent: false,
    weekStart,
    email,
    message: `Đã lưu ${email}! À Point sẽ gửi thông báo ngay khi thực đơn tuần ${packWeekLabel(weekStart)} mở đặt.`,
  };
}

export async function composeMenuLaunchEmail(
  weekStart: string,
  db: DB = pool,
  aiCall: typeof callAI = callAI,
) {
  const week = weekSchema.parse(weekStart);
  const weekLabel = packWeekLabel(week);
  const [recipes, curated] = await Promise.all([
    reviewedWeekMenu(db, week),
    curationData(db, true),
  ]);
  const sampleDishes = [
    ...new Set(recipes.map((recipe) => recipe.name.trim()).filter(Boolean)),
  ].slice(0, 8);
  const packageNames = curated.packages
    .filter((pack) => pack.week_start === week)
    .map((pack) => pack.name.trim())
    .filter(Boolean);

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://apoint-meal-prep.netlify.app"
  ).replace(/\/+$/, "");
  const menuUrl = `${siteUrl}/meal-kits`;

  const ai = await aiCall(
    "menu_launch_email",
    {
      weekStart: week,
      weekLabel,
      dishCount: sampleDishes.length,
      sampleDishes,
      packageNames,
      menuUrl,
    },
    MENU_EMAIL_JSON_SCHEMA,
  );
  const parsed = menuEmailOutputSchema.safeParse(ai.value);
  const content = parsed.success
    ? parsed.data
    : {
        subject: `À Point đã mở thực đơn tuần ${weekLabel}`,
        greeting: "Chào bạn,",
        intro: `Thực đơn Meal Kit tuần ${weekLabel} đã chính thức mở đặt trên À Point với nguyên liệu tươi sơ chế sẵn theo khẩu phần.`,
        highlights:
          sampleDishes.length > 0
            ? sampleDishes.slice(0, 4).map((name) => `Món nổi bật: ${name}`)
            : ["Đầy đủ món trưa & tối cân bằng dinh dưỡng cho cả tuần."],
        closing:
          "Bạn vào chọn món sớm để giữ khung giờ giao phù hợp nhất nhé!",
        ctaLabel: "Xem thực đơn tuần mới",
      };

  const textLines = [
    content.greeting,
    "",
    content.intro,
    "",
    ...content.highlights.map((item) => `- ${item}`),
    ...(packageNames.length
      ? ["", `Gói ăn theo tuần hiện có: ${packageNames.join(", ")}`]
      : []),
    "",
    content.closing,
    `${content.ctaLabel}: ${menuUrl}`,
    "",
    "À Point — Chuẩn từng phần, chất từng bữa.",
  ];

  const html = `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#faf7ee;font-family:Arial,Helvetica,sans-serif;color:#1f2d1f;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;border:1px solid #e4e1d4;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#0e8223;text-transform:uppercase;">À POINT · THỰC ĐƠN TUẦN ${escapeHtml(weekLabel)}</p>
      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#1b2a1b;">${escapeHtml(content.subject)}</h1>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">${escapeHtml(content.greeting)}</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${escapeHtml(content.intro)}</p>
      <ul style="margin:0 0 18px;padding-left:20px;font-size:14px;line-height:1.65;">
        ${content.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
      </ul>
      ${
        packageNames.length
          ? `<p style="margin:0 0 18px;font-size:14px;line-height:1.6;"><strong>Gói ăn theo tuần:</strong> ${escapeHtml(packageNames.join(", "))}</p>`
          : ""
      }
      <p style="margin:0 0 22px;font-size:15px;line-height:1.6;">${escapeHtml(content.closing)}</p>
      <a href="${escapeHtml(menuUrl)}" style="display:inline-block;padding:12px 22px;background:#0e8223;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px;">${escapeHtml(content.ctaLabel)} →</a>
      <p style="margin:24px 0 0;font-size:12px;color:#5a655a;">À Point — Chuẩn từng phần, chất từng bữa.</p>
    </div>
  </body>
</html>`;

  return {
    subject: content.subject,
    text: textLines.join("\n"),
    html,
    aiUsed: parsed.success,
    aiStatus: ai.status,
  };
}

async function dispatchSingleEmail(
  to: string,
  subject: string,
  text: string,
  html: string,
) {
  if (process.env.RESEND_API_KEY) {
    const from =
      process.env.EMAIL_FROM ||
      process.env.SMTP_FROM ||
      "À Point <onboarding@resend.dev>";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ from, to: [to], subject, text, html }),
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new AppError(`Resend lỗi HTTP ${response.status}: ${errText.slice(0, 120)}`, 502);
    }
    return;
  }

  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const host =
    process.env.SMTP_HOST ||
    (user?.toLowerCase().endsWith("@gmail.com") ? "smtp.gmail.com" : "");
  const port = Number(process.env.SMTP_PORT || 465);
  if (!host || !user || !pass) {
    throw new AppError("Chưa cấu hình SMTP hoặc Resend.", 503);
  }
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.EMAIL_FROM || `À Point <${user}>`,
    to,
    subject,
    text,
    html,
  });
}

export async function sendMenuLaunchNotifications(
  rawWeekStart: unknown,
  db: DB = pool,
  options?: {
    aiCall?: typeof callAI;
    sendEmail?: (to: string, subject: string, text: string, html: string) => Promise<void>;
  },
) {
  const weekStart = weekSchema.parse(rawWeekStart);
  const pending = (
    await db.query(
      "SELECT id, email FROM menu_notifications WHERE week_start=$1 AND status IN ('PENDING','FAILED') ORDER BY created_at ASC",
      [weekStart],
    )
  ).rows as { id: string; email: string }[];

  const configured = Boolean(options?.sendEmail) || isMailTransportConfigured();
  if (!pending.length) {
    return {
      weekStart,
      pending: 0,
      sent: 0,
      failed: 0,
      configured,
      aiUsed: false,
      message: "Chưa có email nào đang chờ thông báo cho tuần này.",
    };
  }

  const emailContent = await composeMenuLaunchEmail(
    weekStart,
    db,
    options?.aiCall ?? callAI,
  );

  if (!configured) {
    await db.query(
      "UPDATE menu_notifications SET ai_subject=$2, ai_body=$3 WHERE week_start=$1 AND status IN ('PENDING','FAILED')",
      [weekStart, emailContent.subject, emailContent.text],
    );
    return {
      weekStart,
      pending: pending.length,
      sent: 0,
      failed: 0,
      configured: false,
      aiUsed: emailContent.aiUsed,
      aiStatus: emailContent.aiStatus,
      subject: emailContent.subject,
      preview: emailContent.text,
      message: `AI đã soạn nội dung email cho ${pending.length} người đăng ký, nhưng chưa cấu hình SMTP/Resend để gửi mail thật.`,
    };
  }

  const sender = options?.sendEmail ?? dispatchSingleEmail;
  let sent = 0;
  let failed = 0;
  for (const row of pending) {
    try {
      await sender(
        row.email,
        emailContent.subject,
        emailContent.text,
        emailContent.html,
      );
      await db.query(
        "UPDATE menu_notifications SET status='SENT', ai_subject=$2, ai_body=$3, sent_at=now(), error=NULL WHERE id=$1",
        [row.id, emailContent.subject, emailContent.text],
      );
      sent++;
    } catch (err) {
      const reason = err instanceof Error ? err.message.slice(0, 240) : "Lỗi gửi email";
      await db.query(
        "UPDATE menu_notifications SET status='FAILED', ai_subject=$2, ai_body=$3, error=$4 WHERE id=$1",
        [row.id, emailContent.subject, emailContent.text, reason],
      );
      failed++;
    }
  }

  return {
    weekStart,
    pending: pending.length,
    sent,
    failed,
    configured: true,
    aiUsed: emailContent.aiUsed,
    aiStatus: emailContent.aiStatus,
    subject: emailContent.subject,
    message: `Đã gửi ${sent}/${pending.length} email thông báo mở menu${emailContent.aiUsed ? " (AI soạn nội dung)" : ""}${failed ? `, ${failed} lỗi` : ""}.`,
  };
}

export async function getMenuNotificationStats(
  rawWeekStart: unknown,
  db: DB = pool,
) {
  const weekStart = weekSchema.parse(rawWeekStart);
  const rows = (
    await db.query(
      "SELECT status, ai_subject, sent_at FROM menu_notifications WHERE week_start=$1",
      [weekStart],
    )
  ).rows as { status: string; ai_subject: string | null; sent_at: string | null }[];
  let pendingCount = 0;
  let sentCount = 0;
  let failedCount = 0;
  let lastSubject: string | null = null;
  for (const row of rows) {
    if (row.status === "SENT") sentCount++;
    else if (row.status === "FAILED") failedCount++;
    else pendingCount++;
    if (row.ai_subject) lastSubject = row.ai_subject;
  }
  return {
    weekStart,
    pendingCount,
    sentCount,
    failedCount,
    mailConfigured: isMailTransportConfigured(),
    lastSubject,
  };
}
