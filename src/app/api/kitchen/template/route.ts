import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { requireUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { today, weekStart, addDays } from "@/lib/domain";
import { CATEGORY_TAXONOMY } from "@/lib/ingredient-meta";
import { priceUnitFor } from "@/lib/ingredient-prices";
import { stockUnitFactor } from "@/lib/stock-import";
import type { Ingredient } from "@/lib/types";

type CatalogRow = Pick<Ingredient, "id" | "name" | "category" | "unit" | "kcal_100" | "data_status" | "inventory_mode" | "conversions"> & {
  cost_per_unit: string | null;
  sale_price_per_unit: string | null;
};

const priceFormat = "#,##0.######";
const maxImportRows = 500;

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
    const { rows: items } = await pool.query<CatalogRow>(
      `SELECT i.id, i.name, i.category, i.unit, i.kcal_100, i.data_status,
              i.inventory_mode, i.conversions, p.cost_per_unit, p.sale_price_per_unit
       FROM ingredients i LEFT JOIN ingredient_prices p ON p.ingredient_id = i.id
       WHERE i.archived_at IS NULL ORDER BY i.category, i.name, i.id`,
    );
    const includeCatalogRows = items.length <= maxImportRows;
    const sheet = wb.addWorksheet("Nhap kho");
    sheet.columns = [
      { header: "Thực phẩm", key: "food", width: 34 },
      { header: "Ngày nhập", key: "day", width: 18 },
      { header: "Đơn vị", key: "unit", width: 14 },
      { header: "Số lượng", key: "quantity", width: 16 },
      { header: "Nhóm nguyên liệu", key: "category", width: 30 },
      { header: "Cách lưu kho", key: "mode", width: 20 },
      { header: "Kcal / 100g", key: "kcal", width: 14 },
      { header: "Giá vốn mới / đơn vị", key: "cost", width: 24 },
      { header: "Giá bán mới / đơn vị", key: "sale", width: 24 },
      { header: "Mã nguyên liệu", key: "id", width: 28 },
      { header: "Đơn giá vốn hiện tại", key: "currentCost", width: 26 },
      { header: "Đơn giá bán hiện tại", key: "currentSale", width: 26 },
    ];
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = `A1:L${includeCatalogRows ? items.length + 1 : 1}`;
    const inputFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF7DC" } } as const;
    for (let row = 2; row <= Math.max(301, includeCatalogRows ? items.length + 1 : 1); row++) {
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
      sheet.getCell(row, 8).numFmt = priceFormat;
      sheet.getCell(row, 9).numFmt = priceFormat;
      for (const col of [2, 4, 8, 9]) sheet.getCell(row, col).fill = inputFill;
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
      "NHẬP NGUYÊN LIỆU VÀ GIÁ",
      `Tuần ${week} đến ${addDays(week, 6)}.`,
      includeCatalogRows
        ? "Trang Nhap kho có sẵn nguyên liệu và đơn giá hiện tại. Điền vào ô màu vàng của những dòng cần cập nhật."
        : "Trang Danh muc có đầy đủ nguyên liệu và đơn giá. Chép mã, tên và đơn vị tính giá của các dòng cần nhập sang trang Nhap kho.",
      "Chỉ đổi giá thì điền Giá vốn mới hoặc Giá bán mới và để trống Ngày nhập, Số lượng. Ô giá mới bỏ trống giữ giá đã lưu.",
      "Giá mới tính theo đơn vị cột C. Ví dụ giá 85.000 đồng mỗi kg thì chọn kg và điền số 85000.",
      "Nhập hàng dự kiến thì điền thêm Ngày nhập và Số lượng. File có dòng nhập hàng sẽ thay thế dự kiến của cả tuần.",
      "Thêm nguyên liệu mới trên dòng trống. Có thể điền nhóm, cách lưu kho và kcal. Để trống Mã nguyên liệu cho nguyên liệu mới.",
      "Một nguyên liệu có thể nhập nhiều ngày. Các dòng trùng nguyên liệu và ngày sẽ được cộng lại.",
      "Dùng ngày dd/mm/yyyy hoặc yyyy-mm-dd. Tối đa 500 dòng, 2 MB. Chỉ điền giá trị trong các ô nhập.",
    ])
      guide.addRow([line]);

    const catalog = wb.addWorksheet("Danh muc");
    catalog.columns = [
      { header: "Mã", key: "id", width: 28 },
      { header: "Thực phẩm", key: "name", width: 36 },
      { header: "Nhóm nguyên liệu", key: "category", width: 28 },
      { header: "Đơn vị tồn kho", key: "unit", width: 18 },
      { header: "Kcal / 100g", key: "kcal", width: 14 },
      { header: "Cách lưu kho", key: "mode", width: 22 },
      { header: "Đơn vị tính giá", key: "priceUnit", width: 18 },
      { header: "Giá vốn hiện tại (₫)", key: "cost", width: 25 },
      { header: "Giá bán hiện tại (₫)", key: "sale", width: 25 },
    ];
    catalog.getColumn("cost").numFmt = priceFormat;
    catalog.getColumn("sale").numFmt = priceFormat;
    catalog.views = [{ state: "frozen", ySplit: 1 }];
    catalog.autoFilter = `A1:I${items.length + 1}`;
    for (const [index, i] of items.entries()) {
      const preferred = priceUnitFor(i.unit);
      const basis = stockUnitFactor(preferred.unit, i) === preferred.factor
        ? preferred : { unit: i.unit, factor: 1 };
      const cost = i.cost_per_unit == null ? null : Number(i.cost_per_unit) * basis.factor;
      const sale = i.sale_price_per_unit == null ? null : Number(i.sale_price_per_unit) * basis.factor;
      const category = i.category ?? "Chưa phân nhóm";
      const mode = i.inventory_mode === "PANTRY" ? "Dùng dần" : "Dùng đúng ngày";
      const kcal = i.data_status === "KNOWN" ? Number(i.kcal_100) : null;
      catalog.addRow([
        i.id, i.name, category, i.unit, kcal, mode, basis.unit, cost, sale,
      ]);
      if (!includeCatalogRows) continue;
      const row = sheet.getRow(index + 2);
      row.values = [i.name, null, basis.unit, null, category, mode, kcal, null, null, i.id, cost, sale];
      for (const col of [11, 12]) {
        row.getCell(col).numFmt = `${priceFormat}" ₫/${basis.unit.replaceAll('"', '')}"`;
      }
    }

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
        "Content-Disposition": `attachment; filename="nguyen-lieu-va-gia-${week}.xlsx"`,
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
