import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { utils, write } from "xlsx";
import type { DB } from "../src/lib/db";
import {
  articleFields,
  knowledgeColumns,
  type ImportFile,
} from "../src/lib/knowledge";
import {
  importArticle,
  reviewKnowledgeWorkbook,
} from "../src/lib/knowledge-import";
import {
  deleteKnowledge,
  findKnowledge,
  listKnowledge,
  loadKnowledgeImage,
  pendingKnowledgeImages,
  publishAllKnowledge,
  saveKnowledge,
  storeKnowledgeImage,
} from "../src/lib/knowledge-service";

const imageData = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkP0AAAAASUVORK5CYII=",
  "base64",
);
const content = "## Mục thử nghiệm\n\nHai đoạn kiểm thử.\n**Ví dụ**\n";
const original = [
  "DINHDUONG001",
  "Dinh dưỡng",
  "Tiêu đề thử nghiệm",
  "Cân đối, Bếp",
  content,
];
const training = [
  "GYM001",
  "Gym & Tập luyện",
  "Tiêu đề tập luyện",
  "Tập luyện",
  content,
];

function workbook(
  rows: string[][],
  extension: "xlsx" | "xls" = "xlsx",
  headers: string[] = [...knowledgeColumns],
) {
  const book = utils.book_new();
  utils.book_append_sheet(
    book,
    utils.aoa_to_sheet([headers, ...rows]),
    "Bai_viet",
  );
  const bytes = write(book, {
    bookType: extension === "xls" ? "biff8" : "xlsx",
    type: "buffer",
  });
  return new File([new Uint8Array(bytes)], "bai-viet." + extension);
}

function image(name: string) {
  return new File([imageData], name, { type: "image/png" });
}
function manifest(names: string[]): ImportFile[] {
  return names.map((name) => ({ name, size: imageData.length }));
}

test("Knowledge workbook detects invalid, duplicate and unmatched rows in both Excel formats", async () => {
  const db = {
    query: async () => ({ rows: [{ article_code: "DINHDUONG001" }] }),
  } as unknown as DB;
  for (const suffix of ["xlsx", "xls"] as const) {
    const review = await reviewKnowledgeWorkbook(
      workbook([original, original, training], suffix),
      manifest([
        "dinhduong001.PNG",
        "DINHDUONG001.jpg",
        "DINHDUONG001_01.png",
        "DINHDUONG001_02.png",
        "unused.png",
      ]),
      db,
    );
    assert.equal(review.rows[0].content, content);
    assert.deepEqual(review.rows[0].tags, ["Cân đối", "Bếp"]);
    assert.deepEqual(review.rows[0].images, [
      "DINHDUONG001_01.png",
      "DINHDUONG001_02.png",
    ]);
    assert.deepEqual(review.rows[0].errors, [
      "Mã trùng trong Excel.",
      "Mã đã tồn tại trong hệ thống.",
      "Có nhiều ảnh cover cùng mã.",
    ]);
    assert.deepEqual(review.rows[2].errors, ["Thiếu ảnh cover theo mã."]);
    assert.equal(review.warnings.length, 1);
  }
  const invalid = await reviewKnowledgeWorkbook(
    workbook([["", "Sai", "", "", ""]]),
    manifest(["sai.gif"]),
    db,
  );
  assert.equal(invalid.errors.length, 1);
  assert.deepEqual(invalid.rows[0].errors, [
    "Thiếu mã bài viết.",
    "Thiếu tiêu đề.",
    "Thiếu nội dung.",
    "Chuyên mục không hợp lệ.",
  ]);
  const invalidHeaders = await reviewKnowledgeWorkbook(
    workbook([original], "xlsx", ["Mã"]),
    [],
    db,
  );
  assert.equal(invalidHeaders.errors.length, 1);
});

test("Knowledge draft and image privacy, publish, revision, import and delete use the same database", async () => {
  const pg = new PGlite();
  const db = pg as unknown as DB;
  try {
    await pg.exec(
      "CREATE TABLE users (id text PRIMARY KEY); INSERT INTO users VALUES ('editor'),('other')",
    );
    await pg.exec(
      await readFile("db/migrations/034_knowledge_hub.sql", "utf8"),
    );
    const cover = await storeKnowledgeImage(image("cover.png"), "editor", db);
    const uploaded = await storeKnowledgeImage(
      image("gallery.png"),
      "editor",
      db,
    );
    assert.equal(await loadKnowledgeImage(cover.id, false, db), undefined);
    assert.equal(
      (await pendingKnowledgeImages([cover.id], "other", db)).length,
      0,
    );
    const initial = articleFields.parse({
      articleCode: "article_01",
      category: "nutrition",
      title: "",
      imageIds: [uploaded.id],
    });
    await pg.exec("BEGIN");
    const draft = (await saveKnowledge(db, initial, "editor"))!;
    await pg.exec("COMMIT");
    assert.equal(draft.status, "DRAFT");
    assert.equal(draft.cover, null);
    assert.equal(draft.images[0].position, 1);
    assert.equal(await findKnowledge("article_01", db), undefined);
    assert.equal((await listKnowledge(db)).length, 0);
    const publish = {
      ...initial,
      title: "Tiêu đề",
      content,
      coverId: cover.id,
      status: "PUBLISHED" as const,
    };
    const published = (await saveKnowledge(db, publish, "editor", draft))!;
    assert.equal((await findKnowledge("article_01", db))?.content, content);
    assert.equal(
      (await loadKnowledgeImage(cover.id, false, db))?.content_type,
      "image/png",
    );
    await assert.rejects(
      saveKnowledge(db, publish, "editor", draft),
      /Tải lại/,
    );
    const nowDraft = (await saveKnowledge(
      db,
      { ...publish, status: "DRAFT" },
      "editor",
      published,
    ))!;
    assert.equal(await loadKnowledgeImage(cover.id, false, db), undefined);
    await deleteKnowledge(db, nowDraft.id, nowDraft.revision);
    assert.equal(await loadKnowledgeImage(cover.id, true, db), undefined);

    const cover2 = await storeKnowledgeImage(
      image("images/gym001.PNG"),
      "editor",
      db,
    );
    assert.equal(cover2.name, "gym001.PNG");
    const gallery2 = await storeKnowledgeImage(
      image("GYM001_01.png"),
      "editor",
      db,
    );
    const pending = await pendingKnowledgeImages(
      [cover2.id, gallery2.id],
      "editor",
      db,
    );
    const review = await reviewKnowledgeWorkbook(
      workbook([training]),
      pending,
      db,
    );
    assert.deepEqual(review.rows[0].errors, []);
    const imported = await saveKnowledge(
      db,
      importArticle(
        review.rows[0],
        new Map(pending.map((item) => [item.name, item.id])),
      ),
      "editor",
    );
    assert.equal(imported?.status, "DRAFT");
    assert.equal(imported?.cover?.id, cover2.id);
    assert.equal(imported?.images[0].id, gallery2.id);
    assert.equal(imported?.content, content);
    assert.equal((await listKnowledge(db, true)).length, 1);
    assert.equal((await listKnowledge(db)).length, 0);

    const incompleteDraft = (await saveKnowledge(
      db,
      articleFields.parse({ articleCode: "article_01", category: "nutrition", title: "" }),
      "editor",
    ))!;
    const secondCover = await storeKnowledgeImage(
      image("dinhduong001.PNG"),
      "editor",
      db,
    );
    const secondComplete = (await saveKnowledge(
      db,
      articleFields.parse({
        articleCode: "DINHDUONG001",
        category: "nutrition",
        title: "Bài hoàn chỉnh thứ hai",
        content,
        coverId: secondCover.id,
      }),
      "editor",
    ))!;
    await assert.rejects(
      publishAllKnowledge(db, [
        { id: imported!.id, revision: imported!.revision },
        { id: incompleteDraft.id, revision: incompleteDraft.revision },
      ]),
      /ARTICLE_01/,
    );
    assert.equal((await listKnowledge(db)).length, 0);
    await assert.rejects(
      publishAllKnowledge(db, [{ id: imported!.id, revision: 999 }]),
      /Tải lại/,
    );
    const batch = await publishAllKnowledge(db, [
      { id: imported!.id, revision: imported!.revision },
      { id: secondComplete.id, revision: secondComplete.revision },
    ]);
    assert.equal(batch.published, 2);
    assert.equal((await listKnowledge(db)).length, 2);
    assert.equal(
      (await loadKnowledgeImage(cover2.id, false, db))?.content_type,
      "image/png",
    );
  } finally {
    await pg.close();
  }
});
