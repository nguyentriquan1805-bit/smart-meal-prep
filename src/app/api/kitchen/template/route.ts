import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { requireUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { today, weekStart, addDays } from "@/lib/domain";
import { CATEGORY_TAXONOMY } from "@/lib/ingredient-meta";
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
      { header: "Thực phẩm", key: "food", width: 34 },
      { header: "Ngày nhập", key: "day", width: 18 },
      { header: "Đơn vị", key: "unit", width: 14 },
      { header: "Số lượng", key: "quantity", width: 16 },
      { header: "Nhóm nguyên liệu", key: "category", width: 30 },
      { header: "Cách lưu kho", key: "mode", width: 20 },
      { header: "Kcal / 100g", key: "kcal", width: 14 },
    ];
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = "A1:G1";
    for (let row = 2; row <= 301; row++) {
      sheet.getCell(row, 2).numFmt = "dd/mm/yyyy";
      sheet.getCell(row, 3).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ['"g,kg,ml,l,gói,quả,củ,bó,hộp,chai"'],
        showErrorMessage: false,
      };
      sheet.getCell(row, 4).numFmt = "#,##0.###";
      sheet.getCell(row, 5).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["'Nhom 23'!$A$2:$A$24"],
        showErrorMessage: false,
      };
      sheet.getCell(row, 6).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ['"Dùng đúng ngày,Dùng dần"'],
        showErrorMessage: false,
      };
      sheet.getCell(row, 7).numFmt = "#,##0.#";
    }

    const categoriesSheet = wb.addWorksheet("Nhom 23");
    categoriesSheet.columns = [
      { header: "Nhóm chính (23 nhóm)", key: "name", width: 32 },
      { header: "Nhóm con", key: "sub", width: 34 },
      { header: "Ví dụ", key: "ex", width: 48 },
    ];
    for (const c of CATEGORY_TAXONOMY) {
      categoriesSheet.addRow([c.name, c.subGroup, c.examples]);
    }

    const guide = wb.addWorksheet("Huong dan");
    guide.getColumn(1).width = 110;
    for (const line of [
      "DỰ KIẾN NHẬP HÀNG THEO TUẦN",
      `Tuần ${week} đến ${addDays(week, 6)}.`,
      "File này chỉ lưu dự kiến để soạn menu nháp. Không tạo tồn thực nhập, không dùng để bán.",
      "4 cột bắt buộc trong sheet Nhap kho: Thực phẩm · Ngày nhập · Đơn vị · Số lượng.",
      "3 cột tùy chọn giúp nhập thẳng không cần AI: Nhóm nguyên liệu (dropdown 23 nhóm) · Cách lưu kho · Kcal / 100g.",
      "Nếu bạn tự chọn Nhóm nguyên liệu và điền Kcal / 100g trong Excel cho món mới, hệ thống xác minh ngay tức thì khi lưu dự kiến.",
      "Dùng tên/mã có sẵn trong Danh muc hoặc tự gõ tên thực phẩm mới bất kỳ. Ngày: dd/mm/yyyy hoặc yyyy-mm-dd.",
      "Một nguyên liệu có thể nhập nhiều ngày. Các dòng trùng nguyên liệu và ngày sẽ được cộng lại.",
      "Lưu file mới sẽ THAY THẾ dự kiến cả tuần; giữ nguyên thực nhập và đơn cũ.",
      "Tối đa 500 dòng, 2 MB. Không dùng công thức hoặc liên kết trong ô dữ liệu.",
    ])
      guide.addRow([line]);

    const catalog = wb.addWorksheet("Danh muc");
    catalog.columns = [
      { header: "Mã", key: "id", width: 28 },
      { header: "Thực phẩm", key: "name", width: 36 },
      { header: "Nhóm nguyên liệu", key: "category", width: 28 },
      { header: "Đơn vị", key: "unit", width: 14 },
      { header: "Kcal / 100g", key: "kcal", width: 14 },
      { header: "Cách lưu kho", key: "mode", width: 22 },
    ];
    for (const i of (
      await pool.query(
        "SELECT id,name,category,unit,kcal_100,inventory_mode FROM ingredients WHERE archived_at IS NULL ORDER BY category, name",
      )
    ).rows)
      catalog.addRow([
        i.id,
        i.name,
        i.category ?? "Chưa phân nhóm",
        i.unit,
        Number(i.kcal_100 ?? 0),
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
