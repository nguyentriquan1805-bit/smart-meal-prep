import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await pool.query(
      "SELECT (SELECT count(*) FROM migrations)::integer migrations,(SELECT revision FROM inventory_state WHERE id=1) revision",
    );
    if (result.rows[0].migrations < 18) throw new Error("migration");
    return NextResponse.json({
      service: "smart-meal-prep",
      ready: true,
      migrations: result.rows[0].migrations,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[health] Database check failed:", msg);
    const code = msg.includes("DATABASE_URL")
      ? "MISSING_DATABASE_URL"
      : msg === "migration"
        ? "MIGRATION_INCOMPLETE"
        : "DB_CONNECTION_FAILED";
    return NextResponse.json(
      {
        service: "smart-meal-prep",
        ready: false,
        code,
        error:
          "Database hoặc migration chưa sẵn sàng. Kiểm tra biến môi trường DATABASE_URL và migrations trên PostgreSQL cloud.",
      },
      { status: 503 },
    );
  }
}
