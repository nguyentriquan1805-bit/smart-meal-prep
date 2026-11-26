import { NextRequest, NextResponse } from "next/server";
import { requireUser, rateLimit } from "@/lib/auth";
import { pool } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  parseStockFile,
  importStock,
  stockPlanChanges,
} from "@/lib/stock-import";
import { requireKitchenPermission } from "@/lib/kitchen-permissions";
import { inventorySnapshot } from "@/lib/inventory";
import { weekStart, today, addDays } from "@/lib/domain";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  try {
    const s = await requireUser("KITCHEN");
    await requireKitchenPermission(pool, s, "RECEIVE");
    if (
      req.headers.get("origin") &&
      req.headers.get("origin") !==
        (process.env.APP_ORIGIN ||
          new URL(req.url).protocol + "//" + req.headers.get("host"))
    )
      throw new AppError("Nguồn gửi yêu cầu không hợp lệ.", 403);
    if (Number(req.headers.get("content-length")) > 2 * 1024 * 1024 + 16384)
      throw new AppError("File tối đa 2 MB.", 413);
    await rateLimit("import:" + s.user!.id, 30);
    const form = await req.formData(),
      file = form.get("file");
    if (
      !(file instanceof File) ||
      !file.name.toLowerCase().endsWith(".xlsx") ||
      file.size > 2 * 1024 * 1024
    )
      throw new AppError("Chọn file .xlsx tối đa 2 MB.");
    const week = String(form.get("weekStart") ?? "");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(week) ||
      Number.isNaN(Date.parse(week)) ||
      weekStart(week) !== week ||
      week < weekStart(today()) ||
      week > addDays(weekStart(today()), 56)
    )
      throw new AppError("Chọn tuần sử dụng bắt đầu thứ Hai.");
    const parsed = await parseStockFile(
      Buffer.from(await file.arrayBuffer()),
      (await pool.query("SELECT * FROM ingredients WHERE archived_at IS NULL"))
        .rows,
    );
    if (form.get("mode") === "commit") {
      const revision = Number(form.get("revision"));
      if (!form.has("revision") || !Number.isInteger(revision))
        throw new AppError(
          "Xem trước chênh lệch trước khi thay kế hoạch.",
          422,
        );
      if (parsed.errors.length)
        throw new AppError("Sửa các dòng lỗi trước khi nhập kho.", 422);
      return NextResponse.json(
        await importStock(
          parsed.rows,
          parsed.fileHash,
          file.name,
          s.user!.id,
          week,
          undefined,
          revision,
        ),
      );
    }
    const previous = (
      await pool.query(
        "SELECT 1 FROM inventory_plan_weeks WHERE file_hash=$1 AND week_start=$2",
        [parsed.fileHash, week],
      )
    ).rowCount;
    for (const row of parsed.rows)
      if (row.day < week || row.day > addDays(week, 6))
        parsed.errors.push({
          row: row.row,
          message: "Ngày nhập phải nằm trong tuần đã chọn.",
        });
    const snapshot = await inventorySnapshot();
    return NextResponse.json({
      ...parsed,
      revision: snapshot.revision,
      changes: stockPlanChanges(
        parsed.rows,
        snapshot.rows.filter((r) => r.day >= week && r.day <= addDays(week, 6)),
      ),
      weekStart: week,
      alreadyImported: !!previous,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : "Không đọc được file Excel. Kiểm tra mẫu và tải lại.",
      },
      { status: error instanceof AppError ? error.status : 400 },
    );
  }
}
