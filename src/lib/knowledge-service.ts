import { randomUUID } from "node:crypto";
import { pool, type DB } from "./db";
import { AppError } from "./errors";
import { packageImageType } from "./package-images";
import {
  hasArticleContent,
  knowledgeImagePattern,
  type ArticleInput,
  type KnowledgeArticle,
  type KnowledgeImage,
  type KnowledgeSummary,
} from "./knowledge";

const summaryColumns = `
  a.id,a.article_code AS "articleCode",a.category,a.title,a.excerpt,a.tags,a.featured,a.status,
  a.created_at AS "createdAt",a.updated_at AS "updatedAt",a.published_at AS "publishedAt",a.revision,
  (SELECT json_build_object('id',i.id,'name',i.file_name,'position',i.position)
   FROM knowledge_images i WHERE i.article_id=a.id AND i.position=0) AS cover
`;
const publicOnly =
  "a.status='PUBLISHED' AND a.published_at IS NOT NULL AND btrim(a.title)<>'' AND btrim(a.content)<>''";

export async function listKnowledge(db: DB = pool, internal = false) {
  return (
    await db.query<KnowledgeSummary>(
      "SELECT " +
        summaryColumns +
        " FROM knowledge_articles a " +
        (internal
          ? "ORDER BY a.updated_at DESC,a.id"
          : "WHERE " + publicOnly + " ORDER BY a.published_at DESC,a.id"),
    )
  ).rows;
}

export async function findKnowledge(
  articleCode: string,
  db: DB = pool,
  internal = false,
) {
  const { rows } = await db.query<KnowledgeArticle>(
    "SELECT " +
      summaryColumns +
      ",a.content,a.references_markdown AS sources, " +
      "COALESCE((SELECT json_agg(json_build_object('id',i.id,'name',i.file_name,'position',i.position) ORDER BY i.position) " +
      "FROM knowledge_images i WHERE i.article_id=a.id AND i.position>0),'[]'::json) AS images " +
      "FROM knowledge_articles a WHERE a.article_code=$1" +
      (internal ? "" : " AND " + publicOnly),
    [articleCode.toUpperCase()],
  );
  const article = rows[0];
  return article && (internal || hasArticleContent(article.content))
    ? article
    : undefined;
}

export async function loadKnowledgeImage(
  id: string,
  internal: boolean,
  db: DB = pool,
) {
  return (
    await db.query<{ content: Buffer; content_type: string }>(
      "SELECT i.content,i.content_type FROM knowledge_images i LEFT JOIN knowledge_articles a ON a.id=i.article_id " +
        "WHERE i.id=$1 AND " +
        (internal
          ? "(i.article_id IS NOT NULL OR i.created_at > now()-interval '1 day')"
          : publicOnly),
      [id],
    )
  ).rows[0];
}

export async function storeKnowledgeImage(
  file: File,
  actor: string,
  db: DB = pool,
) {
  const fileName = file.name.split(/[\\/]/).pop() ?? file.name;
  if (fileName.length > 180 || !knowledgeImagePattern.test(fileName))
    throw new AppError(
      "Chỉ nhận ảnh JPG, JPEG, PNG hoặc WebP với tên tối đa 180 ký tự.",
      415,
    );
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = packageImageType(bytes);
  const extension = fileName
    .split(".")
    .pop()!
    .toLowerCase()
    .replace(/^jpg$/, "jpeg");
  if (type !== "image/" + extension)
    throw new AppError("Định dạng ảnh không khớp với tên file.", 415);
  const id = randomUUID();
  await db.query(
    "DELETE FROM knowledge_images WHERE article_id IS NULL AND created_at<=now()-interval '1 day'",
  );
  await db.query(
    "INSERT INTO knowledge_images(id,file_name,content_type,content,uploaded_by) VALUES($1,$2,$3,$4,$5)",
    [id, fileName, type, bytes, actor],
  );
  return { id, name: fileName };
}

export async function saveKnowledge(
  db: DB,
  fields: ArticleInput,
  actor: string,
  existing?: { id: string; revision: number },
) {
  const {
    articleCode,
    category,
    title,
    excerpt,
    tags,
    content,
    sources,
    featured,
    status,
    coverId,
    imageIds,
  } = fields;
  if (
    status === "PUBLISHED" &&
    (!title || !hasArticleContent(content) || !coverId)
  )
    throw new AppError(
      "Bài xuất bản cần có tiêu đề, nội dung và ảnh cover.",
      422,
    );
  const images = coverId ? [coverId, ...imageIds] : imageIds;
  if (new Set(images).size !== images.length)
    throw new AppError("Mỗi ảnh chỉ được dùng một lần trong bài.", 422);
  const id = existing?.id ?? randomUUID();
  const values = [
    id,
    articleCode,
    category,
    title,
    excerpt,
    tags,
    content,
    sources,
    featured,
    status,
  ];
  if (existing) {
    const result = await db.query(
      "UPDATE knowledge_articles SET article_code=$2,category=$3,title=$4,excerpt=$5,tags=$6,content=$7,references_markdown=$8," +
        "featured=$9,status=$10,published_at=CASE WHEN $10='PUBLISHED' THEN COALESCE(published_at,now()) ELSE NULL END,updated_at=now(),revision=revision+1 " +
        "WHERE id=$1 AND revision=$11",
      [...values, existing.revision],
    );
    if (!result.rowCount)
      throw new AppError("Bài viết đã thay đổi. Tải lại trước khi lưu.", 409);
  } else {
    await db.query(
      "INSERT INTO knowledge_articles(id,article_code,category,title,excerpt,tags,content,references_markdown,featured,status,published_at) " +
        "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $10='PUBLISHED' THEN now() END)",
      values,
    );
  }
  await db.query(
    "DELETE FROM knowledge_images WHERE article_id=$1 AND id<>ALL($2::uuid[])",
    [id, images],
  );
  if (images.length) {
    const locked = await db.query<{ id: string }>(
      "SELECT id FROM knowledge_images WHERE id=ANY($1::uuid[]) AND (article_id=$2 OR (article_id IS NULL AND uploaded_by=$3 AND created_at>now()-interval '1 day')) ORDER BY id FOR UPDATE",
      [images, id, actor],
    );
    if (locked.rowCount !== images.length)
      throw new AppError(
        "Có ảnh đã hết hạn hoặc không thuộc bài này. Vui lòng chọn lại.",
        422,
      );
    // Vacate the current positions before applying the new order.
    await db.query(
      "UPDATE knowledge_images SET position=position+100 WHERE article_id=$1",
      [id],
    );
    await db.query(
      "UPDATE knowledge_images i SET article_id=$1,position=input.position::integer-1 FROM unnest($2::uuid[]) WITH ORDINALITY AS input(image_id,position) WHERE i.id=input.image_id",
      [id, coverId ? images : [null, ...images]],
    );
  }
  return findKnowledge(articleCode, db, true);
}

export async function publishAllKnowledge(
  db: DB,
  items: { id: string; revision: number }[],
) {
  if (!items.length)
    throw new AppError("Không có bài viết nháp nào để xuất bản.", 422);
  const expected = new Map(items.map((item) => [item.id, item.revision]));
  if (expected.size !== items.length)
    throw new AppError("Danh sách bài viết bị trùng.", 422);
  const ids = [...expected.keys()];
  const { rows } = await db.query<{
    id: string;
    article_code: string;
    title: string;
    content: string;
    status: string;
    revision: number;
    has_cover: boolean;
  }>(
    "SELECT a.id,a.article_code,a.title,a.content,a.status,a.revision," +
      "EXISTS(SELECT 1 FROM knowledge_images i WHERE i.article_id=a.id AND i.position=0) AS has_cover " +
      "FROM knowledge_articles a WHERE a.id=ANY($1::uuid[]) ORDER BY a.id FOR UPDATE",
    [ids],
  );
  if (
    rows.length !== ids.length ||
    rows.some(
      (row) =>
        row.revision !== expected.get(row.id) || row.status !== "DRAFT",
    )
  )
    throw new AppError(
      "Danh sách bài viết đã thay đổi. Tải lại trước khi xuất bản.",
      409,
    );
  const incomplete = rows
    .filter(
      (row) =>
        !row.title.trim() || !hasArticleContent(row.content) || !row.has_cover,
    )
    .map((row) => row.article_code);
  if (incomplete.length)
    throw new AppError(
      "Có bài chưa đủ tiêu đề, nội dung hoặc ảnh cover: " +
        incomplete.slice(0, 10).join(", ") +
        (incomplete.length > 10
          ? ` (+${incomplete.length - 10} bài khác)`
          : "") +
        ".",
      422,
    );
  await db.query(
    "UPDATE knowledge_articles SET status='PUBLISHED',published_at=COALESCE(published_at,now()),updated_at=now(),revision=revision+1 WHERE id=ANY($1::uuid[]) AND status='DRAFT'",
    [ids],
  );
  return {
    published: rows.length,
    articles: await listKnowledge(db, true),
  };
}

export async function deleteKnowledge(db: DB, id: string, revision: number) {
  const result = await db.query(
    "DELETE FROM knowledge_articles WHERE id=$1 AND revision=$2",
    [id, revision],
  );
  if (!result.rowCount)
    throw new AppError(
      "Bài đã thay đổi hoặc đã bị xóa. Tải lại danh sách.",
      409,
    );
}

export async function pendingKnowledgeImages(
  ids: string[],
  actor: string,
  db: DB,
) {
  return (
    await db.query<Pick<KnowledgeImage, "id" | "name"> & { size: number }>(
      "SELECT id,file_name AS name,octet_length(content) AS size FROM knowledge_images WHERE id=ANY($1::uuid[]) AND uploaded_by=$2 AND article_id IS NULL AND created_at>now()-interval '1 day' ORDER BY id FOR UPDATE",
      [ids, actor],
    )
  ).rows;
}
