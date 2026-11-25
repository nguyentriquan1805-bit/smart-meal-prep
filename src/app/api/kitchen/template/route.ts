import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { requireUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { today, weekStart, addDays } from "@/lib/domain";
export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  try {
    await requireUser("KITCHEN");
    const raw = req.nextUrl.searchParams.get("week") ?? weekStart(today());
    const week =
      /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw))
        ? weekStart(raw)
        : weekStart(today());
    const wb = new ExcelJS.Workbook();
    wb.creator = "Smart Meal-Prep";
    const sheet = wb.addWorksheet("Nhap kho");
    sheet.columns = [
      { header: "Thực phẩm", key: "food", width: 35 },
      { header: "Ngày nhập", key: "day", width: 20 },
      { header: "Đơn vị", key: "unit", width: 14 },
      { header: "Số lượng", key: "quantity", width: 18 },
    ];
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = "A1:D1";
    for (let row = 2; row <= 101; row++) {
      sheet.getCell(row, 2).numFmt = "dd/mm/yyyy";
      sheet.getCell(row, 4).numFmt = "#,##0.###";
    }
    const guide = wb.addWorksheet("Huong dan");
    guide.getColumn(1).width = 105;
    for (const line of [
      "DỰ KIẾN NHẬP HÀNG THEO TUẦN",
      `Tuần ${week} đến ${addDays(week, 6)}.`,
      "File này chỉ lưu dự kiến để soạn menu nháp. Không tạo tồn thực nhập, không dùng để bán.",
      "Điền sheet Nhap kho: Thực phẩm, Ngày nhập, Đơn vị, Số lượng.",
      "Dùng tên hoặc mã chính xác trong Danh muc. Mỗi dòng có ngày dự kiến nhận trong tuần đã chọn.",
      "Ngày: ngày Excel, dd/mm/yyyy hoặc yyyy-mm-dd. Số lượng: số dương, đơn vị g/kg/ml/l/gói phù hợp danh mục.",
      "Một nguyên liệu có thể nhập nhiều ngày. Các dòng trùng nguyên liệu và ngày sẽ được cộng lại.",
      "Lưu file mới sẽ THAY THẾ dự kiến cả tuần; giữ nguyên thực nhập và đơn cũ.",
      "Hàng đã nhận: vào Lịch kho, chọn ngày, bấm Nhập hàng. Gia vị/hàng khô có thể chọn Dùng dần.",
      "Chỉ thực nhập đúng ngày và tồn dùng dần mới được dùng công bố menu sau khi nhân viên duyệt.",
      "Tối đa 500 dòng, 2 MB. Không dùng công thức hoặc liên kết trong ô dữ liệu.",
    ])
      guide.addRow([line]);
    const catalog = wb.addWorksheet("Danh muc");
    catalog.columns = [
      { header: "Mã", key: "id", width: 30 },
      { header: "Thực phẩm", key: "name", width: 38 },
      { header: "Đơn vị", key: "unit", width: 14 },
      { header: "Cách lưu kho", key: "mode", width: 24 },
    ];
    for (const i of (
      await pool.query(
        "SELECT id,name,unit,inventory_mode FROM ingredients WHERE archived_at IS NULL ORDER BY name",
      )
    ).rows)
      catalog.addRow([
        i.id,
        i.name,
        i.unit,
        i.inventory_mode === "PANTRY" ? "Dùng dần" : "Dùng đúng ngày",
      ]);
    for (const s of wb.worksheets) {
      s.getRow(1).font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
        name: "Calibri",
        size: 12,
      };
      s.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF2F482B" },
      };
      s.getRow(1).height = 28;
    }
    return new Response(new Uint8Array(await wb.xlsx.writeBuffer()), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="du-kien-${week}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "Đăng nhập tài khoản bếp để tải mẫu." },
      { status: 403 },
    );
  }
}
