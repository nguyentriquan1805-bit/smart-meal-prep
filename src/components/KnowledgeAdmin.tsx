"use client";

import { useState, type ReactNode } from "react";
import {
  knowledgeCategories,
  knowledgeImageHref,
  knowledgeText,
  splitKnowledgeTags,
  type ArticleInput,
  type KnowledgeArticle,
  type KnowledgeCategory,
  type KnowledgeImage,
  type KnowledgeStatus,
  type KnowledgeSummary,
} from "@/lib/knowledge";
import { KnowledgeStory, knowledgeDate } from "./Knowledge";
import KnowledgeImport from "./KnowledgeImport";
import {
  knowledgeError,
  knowledgeRequest,
  uploadKnowledgeImage,
} from "./knowledge-client";
import { Drawer, Notice } from "./ui";
import styles from "./Knowledge.module.css";

const statuses: Record<KnowledgeStatus, string> = {
  DRAFT: "Bản nháp",
  PUBLISHED: "Đã xuất bản",
};
const categories = Object.entries(knowledgeCategories);
const imageAccept = ".jpg,.jpeg,.png,.webp";

function emptyArticle(): KnowledgeArticle {
  return {
    id: "",
    articleCode: "",
    category: "nutrition",
    title: "",
    excerpt: "",
    tags: [],
    content: "",
    sources: "",
    featured: false,
    cover: null,
    images: [],
    status: "DRAFT",
    revision: 0,
    createdAt: "",
    updatedAt: "",
    publishedAt: null,
  };
}
function fields(
  article: KnowledgeArticle,
  status: KnowledgeStatus,
): ArticleInput {
  return {
    articleCode: article.articleCode,
    category: article.category,
    title: article.title,
    excerpt: article.excerpt,
    tags: article.tags,
    content: article.content,
    sources: article.sources,
    featured: article.featured,
    status,
    coverId: article.cover?.id ?? null,
    imageIds: article.images.map((image) => image.id),
  };
}
function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <label className={styles.field}>
      <span>{title}</span>
      {children}
    </label>
  );
}

function ArticleEditor({
  initial,
  onDismiss,
  onSaved,
}: {
  initial: KnowledgeArticle;
  onDismiss: () => void;
  onSaved: (article: KnowledgeArticle) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [tags, setTags] = useState(initial.tags.join(", "));
  const [preview, setPreview] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const patch = (value: Partial<KnowledgeArticle>) =>
    setDraft((current) => ({ ...current, ...value }));
  const prepared = { ...draft, tags: splitKnowledgeTags(tags) };
  async function upload(files: File[], cover: boolean) {
    if (!files.length) return;
    if (!cover && draft.images.length + files.length > 20) {
      setError("Mỗi bài nhận tối đa 20 ảnh minh họa.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const added: KnowledgeImage[] = [];
      for (const file of files)
        added.push({
          ...(await uploadKnowledgeImage(file)),
          position: cover ? 0 : draft.images.length + added.length + 1,
        });
      patch(
        cover ? { cover: added[0] } : { images: [...draft.images, ...added] },
      );
    } catch (failure) {
      setError(knowledgeError(failure));
    } finally {
      setBusy(false);
    }
  }
  async function save(status: KnowledgeStatus) {
    setBusy(true);
    setError("");
    try {
      const result = await knowledgeRequest<{ article: KnowledgeArticle }>(
        "save",
        {
          fields: fields(prepared, status),
          ...(initial.id
            ? { existing: { id: initial.id, revision: initial.revision } }
            : {}),
        },
      );
      onSaved(result.article);
    } catch (failure) {
      setError(knowledgeError(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      title={
        preview
          ? "Xem trước bài viết"
          : initial.id
            ? "Chỉnh sửa bài viết"
            : "Tạo bài viết"
      }
      className={styles.editorDrawer}
      onClose={() => {
        if (!busy) onDismiss();
      }}
    >
      <div className={styles.editor}>
        {error && <Notice error>{error}</Notice>}
        {preview ? (
          <>
            <button
              type="button"
              className={styles.pill}
              onClick={() => setPreview(false)}
            >
              Quay lại chỉnh sửa
            </button>
            <KnowledgeStory article={prepared} preview />
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save(draft.status);
            }}
          >
            <div className={styles.formGrid}>
              <Field title="Mã bài viết">
                <input
                  autoComplete="off"
                  required
                  maxLength={40}
                  value={draft.articleCode}
                  onChange={(event) =>
                    patch({ articleCode: event.target.value })
                  }
                />
              </Field>
              <Field title="Chuyên mục">
                <select
                  value={draft.category}
                  onChange={(event) =>
                    patch({ category: event.target.value as KnowledgeCategory })
                  }
                >
                  {categories.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field title="Tiêu đề">
              <input
                maxLength={220}
                value={draft.title}
                onChange={(event) => patch({ title: event.target.value })}
              />
            </Field>
            <Field title="Mô tả ngắn">
              <input
                maxLength={600}
                value={draft.excerpt}
                onChange={(event) => patch({ excerpt: event.target.value })}
              />
            </Field>
            <Field title="Tags (cách nhau bằng dấu phẩy)">
              <input
                maxLength={700}
                value={tags}
                onChange={(event) => setTags(event.target.value)}
              />
            </Field>
            <Field title="Nội dung (Markdown)">
              <textarea
                rows={12}
                maxLength={50000}
                value={draft.content}
                onChange={(event) => patch({ content: event.target.value })}
              />
            </Field>
            <p className={styles.helper}>
              Để chèn ảnh vào một đoạn, dùng <code>![Mô tả](image-01)</code>{" "}
              hoặc tên file ảnh đã tải. Ảnh còn lại nằm cuối bài.
            </p>
            <Field title="Nguồn tham khảo (Markdown)">
              <textarea
                rows={3}
                maxLength={10000}
                value={draft.sources}
                onChange={(event) => patch({ sources: event.target.value })}
              />
            </Field>
            <div className={styles.formGrid}>
              <Field title="Ảnh cover">
                <input
                  type="file"
                  accept={imageAccept}
                  disabled={busy}
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = "";
                    void upload(files, true);
                  }}
                />
              </Field>
              <Field title="Ảnh minh họa trong bài">
                <input
                  type="file"
                  accept={imageAccept}
                  multiple
                  disabled={busy}
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = "";
                    void upload(files, false);
                  }}
                />
              </Field>
            </div>
            {(draft.cover || draft.images.length > 0) && (
              <ul className={styles.imageFiles}>
                {[...(draft.cover ? [draft.cover] : []), ...draft.images].map(
                  (image) => (
                    <li key={image.id}>
                      <img src={knowledgeImageHref(image.id)} alt="" />
                      <span>
                        {image.position === 0 ? "Cover · " : ""}
                        {image.name}
                      </span>
                      <button
                        type="button"
                        className={styles.textLink}
                        disabled={busy}
                        onClick={() =>
                          image.id === draft.cover?.id
                            ? patch({ cover: null })
                            : patch({
                                images: draft.images.filter(
                                  (item) => item.id !== image.id,
                                ),
                              })
                        }
                      >
                        Bỏ ảnh
                      </button>
                    </li>
                  ),
                )}
              </ul>
            )}
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={draft.featured}
                onChange={(event) => patch({ featured: event.target.checked })}
              />{" "}
              Bài viết nổi bật
            </label>
            <p>
              Trạng thái hiện tại · <strong>{statuses[draft.status]}</strong>
            </p>
            <div className={styles.filters}>
              <button
                type="button"
                className={styles.pill}
                disabled={busy}
                onClick={onDismiss}
              >
                Hủy
              </button>
              <button
                type="button"
                className={styles.pill}
                disabled={busy}
                onClick={() => setPreview(true)}
              >
                Xem trước
              </button>
              {draft.status === "DRAFT" ? (
                <button type="submit" className={styles.pill} disabled={busy}>
                  Lưu bản nháp
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.pill}
                  disabled={busy}
                  onClick={() => void save("DRAFT")}
                >
                  Gỡ xuất bản
                </button>
              )}
              <button
                type="button"
                className={styles.action}
                disabled={busy}
                onClick={() =>
                  draft.status === "PUBLISHED"
                    ? void save("PUBLISHED")
                    : setConfirmPublish(true)
                }
              >
                {draft.status === "PUBLISHED" ? "Lưu thay đổi" : "Xuất bản"}
              </button>
            </div>
            {confirmPublish && (
              <div className={styles.adminPanel}>
                <p>Bài viết sẽ hiển thị công khai trên trang Kiến thức.</p>
                <div className={styles.filters}>
                  <button
                    type="button"
                    className={styles.pill}
                    disabled={busy}
                    onClick={() => setConfirmPublish(false)}
                  >
                    Quay lại
                  </button>
                  <button
                    type="button"
                    className={styles.action}
                    disabled={busy}
                    onClick={() => void save("PUBLISHED")}
                  >
                    Xác nhận xuất bản
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </Drawer>
  );
}

export default function KnowledgeAdmin({
  initial,
}: {
  initial: KnowledgeSummary[];
}) {
  const [articles, setArticles] = useState(initial);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<KnowledgeArticle>();
  const [preview, setPreview] = useState<KnowledgeArticle>();
  const [deleting, setDeleting] = useState<KnowledgeSummary>();
  const [publishing, setPublishing] = useState<KnowledgeSummary>();
  const [publishingAll, setPublishingAll] = useState<KnowledgeSummary[]>();
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const needle = knowledgeText(query);
  const visible = articles.filter(
    (article) =>
      (!category || category === article.category) &&
      (!status || status === article.status) &&
      knowledgeText(
        [article.articleCode, article.title, ...article.tags].join(" "),
      ).includes(needle),
  );
  const visibleDrafts = visible.filter((article) => article.status === "DRAFT");

  function update(article: KnowledgeArticle) {
    const {
      content: _content,
      sources: _sources,
      images: _images,
      ...summary
    } = article;
    setArticles((current) => [
      summary,
      ...current.filter((item) => item.id !== article.id),
    ]);
    setMessage(
      article.status === "PUBLISHED"
        ? "Đã lưu bài xuất bản."
        : "Đã lưu bản nháp.",
    );
    setEditor(undefined);
  }
  async function act(
    article: KnowledgeSummary,
    action: "edit" | "preview" | "publish" | "unpublish" | "delete",
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "delete") {
        await knowledgeRequest("delete", {
          id: article.id,
          revision: article.revision,
        });
        setArticles((current) =>
          current.filter((item) => item.id !== article.id),
        );
        setDeleting(undefined);
        setMessage("Đã xóa bài viết.");
        return;
      }
      const result = await knowledgeRequest<{ article: KnowledgeArticle }>(
        "articles/" + encodeURIComponent(article.articleCode),
      );
      if (action === "edit") setEditor(result.article);
      if (action === "preview") setPreview(result.article);
      if (action === "publish" || action === "unpublish") {
        const { article: saved } = await knowledgeRequest<{
          article: KnowledgeArticle;
        }>("save", {
          fields: fields(
            result.article,
            action === "publish" ? "PUBLISHED" : "DRAFT",
          ),
          existing: { id: article.id, revision: article.revision },
        });
        update(saved);
        setPublishing(undefined);
      }
    } catch (failure) {
      setError(knowledgeError(failure));
    } finally {
      setBusy(false);
    }
  }
  async function publishAll() {
    if (!publishingAll?.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await knowledgeRequest<{
        published: number;
        articles: KnowledgeSummary[];
      }>("publish-all", {
        items: publishingAll.map(({ id, revision }) => ({ id, revision })),
      });
      setArticles(result.articles);
      setPublishingAll(undefined);
      if (status === "DRAFT") setStatus("PUBLISHED");
      setMessage("Đã xuất bản " + result.published + " bài viết.");
    } catch (failure) {
      setError(knowledgeError(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.admin}>
      <header className={styles.toolbar}>
        <div>
          <h1>Quản lý bài viết</h1>
          <p>Tạo, biên tập và xuất bản bài viết cho trang Kiến thức.</p>
        </div>
        <div className={styles.filters}>
          {visibleDrafts.length > 0 && (
            <button
              type="button"
              className={styles.pill}
              disabled={busy}
              onClick={() => {
                setError("");
                setMessage("");
                setPublishingAll(visibleDrafts);
              }}
            >
              Xuất bản tất cả ({visibleDrafts.length})
            </button>
          )}
          <button
            type="button"
            className={styles.pill}
            onClick={() => setImporting(true)}
          >
            Nhập bài viết hàng loạt
          </button>
          <button
            type="button"
            className={styles.action}
            onClick={() => {
              setMessage("");
              setError("");
              setEditor(emptyArticle());
            }}
          >
            + Tạo bài viết
          </button>
        </div>
      </header>
      {message && <Notice>{message}</Notice>}
      {error && !deleting && !publishing && !publishingAll && (
        <Notice error>{error}</Notice>
      )}
      {importing && (
        <KnowledgeImport
          onClose={() => setImporting(false)}
          onDone={(count, articles) => {
            setArticles(articles);
            setImporting(false);
            setCategory("");
            setStatus("DRAFT");
            setQuery("");
            setMessage("Đã tạo " + count + " bài viết ở trạng thái bản nháp.");
          }}
        />
      )}
      <div className={styles.toolbar}>
        <div
          className={styles.filters}
          role="group"
          aria-label="Lọc theo chuyên mục"
        >
          <button
            type="button"
            className={styles.pill}
            aria-pressed={!category}
            onClick={() => setCategory("")}
          >
            Tất cả
          </button>
          {categories.map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={styles.pill}
              aria-pressed={category === key}
              onClick={() => setCategory(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={styles.filters}>
          <select
            aria-label="Lọc theo trạng thái"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">Mọi trạng thái</option>
            <option value="DRAFT">Bản nháp</option>
            <option value="PUBLISHED">Đã xuất bản</option>
          </select>
          <input
            type="search"
            aria-label="Tìm bài viết nội bộ"
            placeholder="Tìm mã, tiêu đề hoặc tag…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      <div className={styles.tableScroll}>
        <table>
          <thead>
            <tr>
              <th>Mã / Bài viết</th>
              <th>Chuyên mục</th>
              <th>Tags</th>
              <th>Cập nhật</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((article) => (
              <tr key={article.id}>
                <td>
                  <div className={styles.tableTitle}>
                    {article.cover && (
                      <img
                        src={knowledgeImageHref(article.cover.id)}
                        alt=""
                        loading="lazy"
                      />
                    )}
                    <div>
                      <small>{article.articleCode}</small>
                      <strong>{article.title || "Chưa có tiêu đề"}</strong>
                    </div>
                  </div>
                </td>
                <td>{knowledgeCategories[article.category]}</td>
                <td>{article.tags.join(", ") || "—"}</td>
                <td>
                  <time dateTime={new Date(article.updatedAt).toISOString()}>
                    {knowledgeDate(article.updatedAt)}
                  </time>
                </td>
                <td>
                  <span className={styles.status} data-status={article.status}>
                    {statuses[article.status]}
                  </span>
                </td>
                <td>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(article, "edit")}
                    >
                      Chỉnh sửa
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(article, "preview")}
                    >
                      Xem trước
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (article.status === "PUBLISHED")
                          void act(article, "unpublish");
                        else {
                          setError("");
                          setPublishing(article);
                        }
                      }}
                    >
                      {article.status === "PUBLISHED"
                        ? "Gỡ xuất bản"
                        : "Xuất bản"}
                    </button>
                    <button
                      type="button"
                      className={styles.danger}
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setDeleting(article);
                      }}
                    >
                      Xóa
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && (
          <p className={styles.empty}>
            {articles.length
              ? "Không có bài viết phù hợp."
              : "Chưa có bài viết. Bạn có thể tạo bài mới hoặc nhập từ Excel."}
          </p>
        )}
      </div>
      {editor && (
        <ArticleEditor
          key={editor.id}
          initial={editor}
          onDismiss={() => setEditor(undefined)}
          onSaved={update}
        />
      )}
      {preview && (
        <Drawer
          title="Xem trước bài viết"
          className={styles.editorDrawer}
          onClose={() => setPreview(undefined)}
        >
          <KnowledgeStory article={preview} preview />
        </Drawer>
      )}
      {publishing && (
        <Drawer
          title="Xuất bản bài viết?"
          onClose={() => {
            if (!busy) setPublishing(undefined);
          }}
        >
          <div className={styles.editor}>
            <p>
              Bài “{publishing.title || publishing.articleCode}” sẽ hiển thị
              công khai.
            </p>
            {error && <Notice error>{error}</Notice>}
            <div className={styles.filters}>
              <button
                type="button"
                className={styles.pill}
                disabled={busy}
                onClick={() => setPublishing(undefined)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={styles.action}
                disabled={busy}
                onClick={() => void act(publishing, "publish")}
              >
                Xác nhận xuất bản
              </button>
            </div>
          </div>
        </Drawer>
      )}
      {publishingAll && (
        <Drawer
          title="Xuất bản tất cả bài viết?"
          onClose={() => {
            if (!busy) setPublishingAll(undefined);
          }}
        >
          <div className={styles.editor}>
            <p>
              {publishingAll.length} bài viết ở trạng thái bản nháp sẽ hiển thị
              công khai trên trang Kiến thức.
            </p>
            {error && <Notice error>{error}</Notice>}
            <div className={styles.filters}>
              <button
                type="button"
                className={styles.pill}
                disabled={busy}
                onClick={() => setPublishingAll(undefined)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={styles.action}
                disabled={busy}
                onClick={() => void publishAll()}
              >
                Xác nhận xuất bản tất cả
              </button>
            </div>
          </div>
        </Drawer>
      )}
      {deleting && (
        <Drawer
          title="Xóa bài viết?"
          onClose={() => {
            if (!busy) setDeleting(undefined);
          }}
        >
          <div className={styles.editor}>
            <p>
              Bài “{deleting.title || deleting.articleCode}” và ảnh của bài sẽ
              bị xóa.
            </p>
            {error && <Notice error>{error}</Notice>}
            <div className={styles.filters}>
              <button
                type="button"
                className={styles.pill}
                disabled={busy}
                onClick={() => setDeleting(undefined)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={styles.action}
                disabled={busy}
                onClick={() => void act(deleting, "delete")}
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </Drawer>
      )}
    </div>
  );
}
