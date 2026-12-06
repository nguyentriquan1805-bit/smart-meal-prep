import { read, utils } from "xlsx";
import { z } from "zod";
import type { DB } from "./db";
import { AppError } from "./errors";
import {
  articleFields,
  hasArticleContent,
  knowledgeCategories,
  knowledgeCode,
  knowledgeColumns,
  knowledgeImagePattern,
  knowledgeMaxImageBytes,
  knowledgeMaxRows,
  knowledgeMaxWorkbookBytes,
  knowledgeText,
  splitKnowledgeTags,
  type ImportFile,
  type ImportReview,
  type KnowledgeCategory,
} from "./knowledge";

export async function reviewKnowledgeWorkbook(
  file: File,
  images: ImportFile[],
  db: DB,
): Promise<ImportReview> {
  const review: ImportReview = { errors: [], warnings: [], rows: [] };
  const bytes = Buffer.from(await file.arrayBuffer());
  const startsWith = (hex: string) =>
    bytes.subarray(0, hex.length / 2).toString("hex") === hex;
  if (
    bytes.length > knowledgeMaxWorkbookBytes ||
    (!(/\.xlsx$/i.test(file.name) && startsWith("504b0304")) &&
      !(
        /\.xls$/i.test(file.name) &&
        (startsWith("d0cf11e0a1b11ae1") || startsWith("0908"))
      ))
  ) {
    throw new AppError(
      "Chọn file Excel .xlsx hoặc .xls hợp lệ, tối đa 2 MB.",
      415,
    );
  }
  let cells: unknown[][];
  try {
    const book = read(bytes, {
      type: "buffer",
      sheetRows: knowledgeMaxRows + 2,
      sheets: 0,
      cellFormula: false,
      cellHTML: false,
      cellText: false,
    });
    cells = utils.sheet_to_json(book.Sheets[book.SheetNames[0]], {
      header: 1,
      raw: true,
      blankrows: true,
      defval: "",
    });
  } catch {
    throw new AppError(
      "Không đọc được workbook. Hãy thử lại với file mẫu.",
      422,
    );
  }
  const header = (cells.shift() ?? []).map((value) => String(value).trim());
  const indices = knowledgeColumns.map((key) => header.indexOf(key));
  if (
    indices.includes(-1) ||
    knowledgeColumns.some(
      (key) => header.filter((value) => value === key).length > 1,
    )
  )
    return {
      ...review,
      errors: [
        "Hàng đầu phải có đủ 5 cột đúng tên như file mẫu, mỗi cột một lần.",
      ],
    };
  if (cells.length > knowledgeMaxRows)
    return {
      ...review,
      errors: [
        "Mỗi lượt nhập nhận tối đa " + knowledgeMaxRows + " dòng bài viết.",
      ],
    };
  const occurrences = new Map<string, number>();
  for (const [index, cellsRow] of cells.entries()) {
    const values = indices.map((column) => String(cellsRow[column] ?? ""));
    if (!values.some((value) => value.trim())) continue;
    const [rawCode, rawCategory, rawTitle, rawTags, content] = values;
    const code = rawCode.trim().toUpperCase();
    occurrences.set(code, 1 + (occurrences.get(code) ?? 0));
    review.rows.push({
      row: index + 2,
      articleCode: code,
      category: rawCategory.trim(),
      title: rawTitle.trim(),
      tags: splitKnowledgeTags(rawTags),
      content,
      cover: null,
      images: [],
      errors: [],
    });
  }
  if (!review.rows.length)
    review.errors.push("Excel chưa có dòng bài viết nào.");
  const codes = [...occurrences.keys()].filter(
    (code) => knowledgeCode.safeParse(code).success,
  );
  const existing = new Set(
    (
      await db.query<{ article_code: string }>(
        "SELECT article_code FROM knowledge_articles WHERE article_code=ANY($1::text[])",
        [codes],
      )
    ).rows.map((row) => row.article_code),
  );
  const byCode = new Map<
    string,
    { cover: string[]; gallery: Map<string, string[]> }
  >();
  for (const code of codes) byCode.set(code, { cover: [], gallery: new Map() });
  for (const image of images) {
    if (image.name.startsWith(".")) continue;
    if (
      !knowledgeImagePattern.test(image.name) ||
      image.size < 12 ||
      image.size > knowledgeMaxImageBytes ||
      image.valid === false
    ) {
      review.errors.push("Ảnh không hợp lệ hoặc vượt 2 MB: " + image.name);
      continue;
    }
    const stem = image.name.replace(knowledgeImagePattern, "").toUpperCase();
    const full = byCode.get(stem);
    const suffix = stem.match(/^(.+)_(\d{2})$/);
    const parent = suffix && byCode.get(suffix[1]);
    if (full) full.cover.push(image.name);
    else if (suffix && parent) {
      const position = suffix[2];
      parent.gallery.set(position, [
        ...(parent.gallery.get(position) ?? []),
        image.name,
      ]);
    } else review.warnings.push("Ảnh không có mã tương ứng: " + image.name);
  }
  for (const row of review.rows) {
    const { articleCode, title, category, content, tags } = row;
    const format = knowledgeCode.safeParse(articleCode);
    if (!format.success)
      row.errors.push(
        articleCode ? format.error.issues[0].message : "Thiếu mã bài viết.",
      );
    if ((occurrences.get(articleCode) ?? 0) > 1 && articleCode)
      row.errors.push("Mã trùng trong Excel.");
    if (existing.has(articleCode))
      row.errors.push("Mã đã tồn tại trong hệ thống.");
    if (!title) row.errors.push("Thiếu tiêu đề.");
    else if (title.length > 220) row.errors.push("Tiêu đề vượt 220 ký tự.");
    if (tags.length > 15 || tags.some((tag) => tag.length > 45))
      row.errors.push("Tối đa 15 tag, mỗi tag tối đa 45 ký tự.");
    if (!hasArticleContent(content)) row.errors.push("Thiếu nội dung.");
    else if (content.length > 50000)
      row.errors.push("Nội dung vượt 50.000 ký tự.");
    if (!categoryKey(category)) row.errors.push("Chuyên mục không hợp lệ.");
    const match = byCode.get(articleCode);
    if (articleCode && !match?.cover.length)
      row.errors.push("Thiếu ảnh cover theo mã.");
    else if (match && match.cover.length > 1)
      row.errors.push("Có nhiều ảnh cover cùng mã.");
    row.cover = match?.cover[0] ?? null;
    for (const [, files] of [...(match?.gallery ?? [])].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (files.length > 1)
        row.errors.push("Ảnh minh họa trùng thứ tự: " + files.join(", "));
      row.images.push(files[0]);
    }
    if (row.images.length > 20)
      row.errors.push("Mỗi bài nhận tối đa 20 ảnh minh họa.");
  }
  return review;
}

function categoryKey(input: string) {
  return (Object.keys(knowledgeCategories) as KnowledgeCategory[]).find(
    (key) => knowledgeText(knowledgeCategories[key]) === knowledgeText(input),
  );
}

export function importArticle(
  row: ImportReview["rows"][number],
  uploaded: Map<string, string>,
) {
  return articleFields.parse({
    articleCode: row.articleCode,
    title: row.title,
    category: categoryKey(row.category),
    tags: row.tags,
    content: row.content,
    coverId: uploaded.get(row.cover!),
    imageIds: row.images.map((name) => uploaded.get(name)),
  });
}

export const photoManifest = z.array(
  z.object({
    name: z.string().min(1).max(180),
    size: z.number().int().nonnegative(),
    valid: z.boolean().optional(),
  }),
);
