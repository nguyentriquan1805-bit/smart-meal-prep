import ExcelJS from "exceljs";
import { z } from "zod";
import { requireUser, session } from "@/lib/auth";
import { pool, transaction } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requireKitchenPermission } from "@/lib/kitchen-permissions";
import { assertRequestOrigin } from "@/lib/request-origin";
import {
  articleFields,
  knowledgeCode,
  knowledgeColumns,
  knowledgeMaxImages,
  knowledgeMaxImageBytes,
  knowledgeMaxWorkbookBytes,
} from "@/lib/knowledge";
import {
  deleteKnowledge,
  findKnowledge,
  listKnowledge,
  loadKnowledgeImage,
  pendingKnowledgeImages,
  publishAllKnowledge,
  saveKnowledge,
  storeKnowledgeImage,
} from "@/lib/knowledge-service";
import {
  importArticle,
  photoManifest,
  reviewKnowledgeWorkbook,
} from "@/lib/knowledge-import";

export const runtime = "nodejs";
type Context = { params: Promise<{ action: string[] }> };
const internalHeaders = { "Cache-Control": "private, no-store" };
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: internalHeaders });

function errorResponse(error: unknown) {
  if (error instanceof AppError)
    return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError)
    return json(
      { error: error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      422,
    );
  if (error instanceof SyntaxError)
    return json({ error: "Yêu cầu không hợp lệ." }, 400);
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "23505"
  )
    return json(
      { error: "Mã bài viết đã tồn tại. Vui lòng kiểm tra lại danh sách." },
      409,
    );
  console.error("[knowledge]", error);
  return json({ error: "Chưa hoàn tất thao tác. Vui lòng thử lại." }, 500);
}

async function staff() {
  const actor = await requireUser("KITCHEN");
  await requireKitchenPermission(pool, actor, "MENU");
  return actor;
}

async function limitedForm(req: Request, limit: number) {
  const type = req.headers.get("content-type");
  if (!type?.startsWith("multipart/form-data"))
    throw new AppError("Thiếu dữ liệu tải lên.", 415);
  const reader = req.body?.getReader();
  if (!reader) throw new AppError("Thiếu dữ liệu tải lên.", 400);
  const chunks: Buffer[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new AppError("File hoặc biểu mẫu quá lớn.", 413);
    }
    chunks.push(Buffer.from(value));
  }
  try {
    return await new Response(new Uint8Array(Buffer.concat(chunks)), {
      headers: { "content-type": type },
    }).formData();
  } catch {
    throw new AppError("Không đọc được dữ liệu tải lên.", 422);
  }
}

function fileFrom(form: FormData, key: string, limit: number) {
  const file = form.get(key);
  if (!(file instanceof File) || !file.size)
    throw new AppError("Chọn file trước khi tiếp tục.", 422);
  if (file.size > limit) throw new AppError("File vượt quá 2 MB.", 413);
  return file;
}

export async function GET(_: Request, { params }: Context) {
  try {
    const [action, value, ...extra] = (await params).action;
    if (extra.length) return json({ error: "Không tìm thấy." }, 404);
    if (action === "images" && value && z.uuid().safeParse(value).success) {
      let image = await loadKnowledgeImage(value, false);
      if (!image) {
        const actor = await session();
        if (actor?.user?.role === "KITCHEN") {
          await requireKitchenPermission(pool, actor, "MENU");
          image = await loadKnowledgeImage(value, true);
        }
      }
      if (!image) return json({ error: "Không tìm thấy ảnh." }, 404);
      return new Response(new Uint8Array(image.content), {
        headers: {
          ...internalHeaders,
          "Content-Type": image.content_type,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    await staff();
    if (action === "articles" && !value)
      return json({ articles: await listKnowledge(pool, true) });
    if (action === "articles" && value) {
      const article = await findKnowledge(
        knowledgeCode.parse(value),
        pool,
        true,
      );
      return article
        ? json({ article })
        : json({ error: "Không tìm thấy bài." }, 404);
    }
    if (action === "template" && !value) {
      const book = new ExcelJS.Workbook();
      const sheet = book.addWorksheet("Bai_viet", {
        views: [{ state: "frozen", ySplit: 1 }],
      });
      sheet.columns = knowledgeColumns.map((header, index) => ({
        header,
        key: header,
        width: [22, 24, 36, 30, 66][index],
      }));
      sheet.getRow(1).font = { bold: true, color: { argb: "FFFCFBEC" } };
      sheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0E8223" },
      };
      const data = await book.xlsx.writeBuffer();
      return new Response(new Uint8Array(data), {
        headers: {
          ...internalHeaders,
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition":
            'attachment; filename="apoint-mau-bai-viet.xlsx"',
        },
      });
    }
    return json({ error: "Không tìm thấy." }, 404);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request, { params }: Context) {
  try {
    assertRequestOrigin(req);
    const actor = (await staff()).user.id;
    const [action, ...extra] = (await params).action;
    if (extra.length) return json({ error: "Không tìm thấy." }, 404);
    if (action === "images") {
      const form = await limitedForm(req, knowledgeMaxImageBytes + 16384);
      return json(
        await storeKnowledgeImage(
          fileFrom(form, "file", knowledgeMaxImageBytes),
          actor,
        ),
        201,
      );
    }
    if (action === "save") {
      const data = z
        .object({
          fields: articleFields,
          existing: z
            .object({ id: z.uuid(), revision: z.number().int().positive() })
            .optional(),
        })
        .parse(await req.json());
      return json({
        article: await transaction((db) =>
          saveKnowledge(db, data.fields, actor, data.existing),
        ),
      });
    }
    if (action === "publish-all") {
      const { items } = z
        .object({
          items: z
            .array(
              z.object({
                id: z.uuid(),
                revision: z.number().int().positive(),
              }),
            )
            .min(1, "Không có bài viết nháp nào để xuất bản.")
            .max(1000)
            .refine(
              (list) => new Set(list.map((item) => item.id)).size === list.length,
              "Danh sách bài viết bị trùng.",
            ),
        })
        .parse(await req.json());
      return json(
        await transaction((db) => publishAllKnowledge(db, items)),
      );
    }
    if (action === "delete") {
      const { id, revision } = z
        .object({ id: z.uuid(), revision: z.number().int().positive() })
        .parse(await req.json());
      await transaction((db) => deleteKnowledge(db, id, revision));
      return json({ deleted: true });
    }
    if (action === "review" || action === "import") {
      const form = await limitedForm(
        req,
        knowledgeMaxWorkbookBytes + 256 * 1024,
      );
      const file = fileFrom(form, "workbook", knowledgeMaxWorkbookBytes);
      if (action === "review") {
        const manifest = photoManifest
          .max(knowledgeMaxImages)
          .parse(JSON.parse(String(form.get("photos") ?? "[]")));
        return json(await reviewKnowledgeWorkbook(file, manifest, pool));
      }
      const ids = z
        .array(z.uuid())
        .max(knowledgeMaxImages)
        .parse(JSON.parse(String(form.get("ids") ?? "[]")));
      return await transaction(async (db) => {
        const uploaded = await pendingKnowledgeImages(ids, actor, db);
        if (uploaded.length !== ids.length)
          throw new AppError(
            "Ảnh tải lên đã hết hạn hoặc đã được dùng. Hãy kiểm tra lại.",
            409,
          );
        const review = await reviewKnowledgeWorkbook(file, uploaded, db);
        if (
          review.errors.length ||
          review.rows.some((row) => row.errors.length)
        )
          return json({ review, created: 0 }, 422);
        const byName = new Map(uploaded.map((image) => [image.name, image.id]));
        for (const row of [...review.rows].sort((a, b) =>
          a.articleCode.localeCompare(b.articleCode),
        )) {
          await saveKnowledge(db, importArticle(row, byName), actor);
        }
        return json(
          {
            created: review.rows.length,
            articles: await listKnowledge(db, true),
          },
          201,
        );
      });
    }
    return json({ error: "Không tìm thấy." }, 404);
  } catch (error) {
    return errorResponse(error);
  }
}
