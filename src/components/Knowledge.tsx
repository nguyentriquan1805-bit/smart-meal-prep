import Link from "next/link";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkBreaks from "remark-breaks";
import {
  knowledgeCategories,
  knowledgeHref,
  knowledgeImageHref,
  knowledgeText,
  type KnowledgeArticle,
  type KnowledgeCategory,
  type KnowledgeImage,
  type KnowledgeSummary,
} from "@/lib/knowledge";
import styles from "./Knowledge.module.css";

const categories = [
  {
    id: "nutrition",
    image: "nutrition",
    note: "Hiểu thêm về thực phẩm, khẩu phần và cách xây dựng thói quen ăn uống cân đối.",
  },
  {
    id: "training",
    image: "training",
    note: "Tìm hiểu về vận động, tập luyện và cách chăm sóc cơ thể trong quá trình rèn luyện.",
  },
] as const;
const categoryLink = (category?: KnowledgeCategory, query?: string) => {
  const search = new URLSearchParams();
  if (category) search.set("category", category);
  if (query) search.set("q", query);
  return (
    "/knowledge" + (search.size ? "?" + search.toString() : "") + "#bai-viet"
  );
};
export const knowledgeDate = (value: string) =>
  new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));

function Tag({ category }: { category: KnowledgeCategory }) {
  return (
    <span className={styles.tag} data-category={category}>
      {knowledgeCategories[category]}
    </span>
  );
}

function Cards({ articles }: { articles: KnowledgeSummary[] }) {
  return (
    <div className={styles.cards}>
      {articles.map((article) => (
        <article
          className={styles.card}
          data-category={article.category}
          key={article.id}
        >
          <Link href={knowledgeHref(article.articleCode)}>
            {article.cover && (
              <img
                src={knowledgeImageHref(article.cover.id)}
                alt=""
                loading="lazy"
              />
            )}
            <div className={styles.cardCopy}>
              <Tag category={article.category} />
              <h3>{article.title}</h3>
              {article.excerpt && <p>{article.excerpt}</p>}
              <span className={styles.textLink}>Đọc bài viết →</span>
            </div>
          </Link>
        </article>
      ))}
    </div>
  );
}

export function KnowledgeHub({
  articles,
  category,
  query,
}: {
  articles: KnowledgeSummary[];
  category?: KnowledgeCategory;
  query: string;
}) {
  const words = knowledgeText(query).split(/\s+/).filter(Boolean);
  const visible = articles.filter(
    (article) =>
      (!category || article.category === category) &&
      words.every((word) =>
        knowledgeText(
          [
            article.title,
            article.excerpt,
            knowledgeCategories[article.category],
            ...article.tags,
          ].join(" "),
        ).includes(word),
      ),
  );
  const featured = visible.filter((article) => article.featured);
  const ordinary = visible.filter((article) => !article.featured);
  return (
    <div className={"ap-wrap " + styles.hub}>
      <section className={styles.hero}>
        <div>
          <span className={styles.kicker}>À POINT · Góc kiến thức</span>
          <h1>Ăn hiểu hơn. Tập vui hơn.</h1>
          <p>
            Những bài viết dễ hiểu về dinh dưỡng và tập luyện, giúp bạn có thêm
            cơ sở để chăm sóc cơ thể và xây dựng thói quen phù hợp với mình.
          </p>
        </div>
        <figure className={styles.heroImage}>
          <img
            src="/images/knowledge/hero.png"
            alt="Minh họa bữa ăn tươi và dụng cụ vận động"
            fetchPriority="high"
          />
        </figure>
      </section>
      <section aria-labelledby="knowledge-categories">
        <header className={styles.toolbar}>
          <h2 id="knowledge-categories">Chuyên mục chính</h2>
          <p>Chọn chuyên mục để lọc bài viết bên dưới</p>
        </header>
        <div className={styles.categoryGrid}>
          {categories.map((item) => (
            <Link
              key={item.id}
              className={styles.categoryCard}
              data-category={item.id}
              href={categoryLink(item.id, query)}
              scroll={false}
            >
              <div>
                <h3>{knowledgeCategories[item.id]}</h3>
                <p>{item.note}</p>
                <span className={styles.textLink}>
                  Xem bài viết {knowledgeCategories[item.id]}
                </span>
              </div>
              <img
                src={"/images/knowledge/" + item.image + ".png"}
                alt=""
                loading="lazy"
              />
            </Link>
          ))}
        </div>
      </section>
      <section
        id="bai-viet"
        aria-labelledby="knowledge-articles"
        className={styles.results}
      >
        <div className={styles.toolbar}>
          <div className={styles.filters}>
            <h2 id="knowledge-articles">Bài viết nổi bật</h2>
            <Link
              className={styles.pill}
              href={categoryLink(undefined, query)}
              aria-current={!category ? "true" : undefined}
              scroll={false}
            >
              Tất cả
            </Link>
            {categories.map((item) => (
              <Link
                key={item.id}
                className={styles.pill}
                href={categoryLink(item.id, query)}
                aria-current={category === item.id ? "true" : undefined}
                scroll={false}
              >
                {knowledgeCategories[item.id]}
              </Link>
            ))}
          </div>
          <form action="/knowledge#bai-viet" className={styles.search}>
            {category && (
              <input type="hidden" name="category" value={category} />
            )}
            <input
              key={query}
              type="search"
              name="q"
              defaultValue={query}
              maxLength={160}
              placeholder="Tìm nhanh bài viết…"
              aria-label="Tìm nhanh bài viết"
            />
            <button type="submit">Tìm</button>
          </form>
        </div>
        {featured.length > 0 && <Cards articles={featured} />}
        {ordinary.length > 0 && (
          <>
            <h2>
              {featured.length ? "Các bài viết khác" : "Danh sách bài viết"}
            </h2>
            <Cards articles={ordinary} />
          </>
        )}
        {!visible.length && (
          <div className={styles.empty}>
            <h3>
              {articles.length
                ? "Chưa tìm thấy bài viết phù hợp"
                : "Bài viết đang được chuẩn bị"}
            </h3>
            {articles.length ? (
              <Link className={styles.textLink} href={categoryLink()}>
                Xem tất cả bài viết
              </Link>
            ) : (
              <p>Ghé lại khi À Point có bài viết mới.</p>
            )}
          </div>
        )}
      </section>
      <section className={styles.cta}>
        <h2>Hiểu hơn về cách ăn uống, bắt đầu từ những bữa ăn vừa vặn.</h2>
        <Link className={styles.action} href="/meal-kits">
          Khám phá thực đơn À Point →
        </Link>
      </section>
    </div>
  );
}

function locateImage(src: string, images: KnowledgeImage[]) {
  const ordinal = src.match(/^image-(\d{2})$/i);
  if (ordinal) return images[Number(ordinal[1]) - 1];
  return images.find(
    (image) =>
      image.name.toLowerCase() === src.toLowerCase() ||
      knowledgeImageHref(image.id) === src,
  );
}

export function KnowledgeStory({
  article,
  related = [],
  preview = false,
}: {
  article: KnowledgeArticle;
  related?: KnowledgeSummary[];
  preview?: boolean;
}) {
  const headings = article.content.split(/\r?\n/).flatMap((line, index) => {
    const heading = line.match(/^#{1,3}\s+(.+?)\s*#*\s*$/);
    return heading
      ? [{ id: "muc-" + (index + 1), label: heading[1].replace(/[*_]/g, "") }]
      : [];
  });
  const placed = new Set(
    [...article.content.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].flatMap(
      (match) => {
        const image = locateImage(match[1], article.images);
        return image ? [image.id] : [];
      },
    ),
  );
  return (
    <div className={(preview ? "" : "ap-wrap ") + styles.story}>
      {!preview && (
        <nav className={styles.breadcrumb} aria-label="Đường dẫn">
          <Link href="/">Trang chủ</Link>
          <span aria-hidden="true">/</span>
          <Link href="/knowledge">Kiến thức</Link>
          <span aria-hidden="true">/</span>
          <Link href={categoryLink(article.category)}>
            {knowledgeCategories[article.category]}
          </Link>
        </nav>
      )}
      <div className={styles.storyGrid}>
        <article>
          <header className={styles.storyHeader}>
            <Tag category={article.category} />
            <h1>{article.title || "Bài viết chưa có tiêu đề"}</h1>
            {article.excerpt && <p>{article.excerpt}</p>}
            {article.tags.length > 0 && (
              <ul className={styles.tags}>
                {article.tags.map((tag) => (
                  <li key={tag}>{tag}</li>
                ))}
              </ul>
            )}
            {article.publishedAt && (
              <time dateTime={new Date(article.publishedAt).toISOString()}>
                Ngày đăng {knowledgeDate(article.publishedAt)}
              </time>
            )}
          </header>
          {article.cover && (
            <figure className={styles.storyCover}>
              <img src={knowledgeImageHref(article.cover.id)} alt="" />
            </figure>
          )}
          <div className={styles.prose}>
            {article.content ? (
              <Markdown
                skipHtml
                remarkPlugins={[remarkBreaks]}
                urlTransform={(value, key) =>
                  key === "src" ? value : defaultUrlTransform(value)
                }
                components={{
                  h1: ({ node, children }) => (
                    <h2 id={"muc-" + node?.position?.start.line}>{children}</h2>
                  ),
                  h2: ({ node, children }) => (
                    <h2 id={"muc-" + node?.position?.start.line}>{children}</h2>
                  ),
                  h3: ({ node, children }) => (
                    <h3 id={"muc-" + node?.position?.start.line}>{children}</h3>
                  ),
                  img: ({ src, alt }) => {
                    const image =
                      typeof src === "string"
                        ? locateImage(src, article.images)
                        : undefined;
                    return image ? (
                      <img
                        src={knowledgeImageHref(image.id)}
                        alt={alt || ""}
                        loading="lazy"
                      />
                    ) : null;
                  },
                }}
              >
                {article.content}
              </Markdown>
            ) : (
              preview && <p>Bản nháp chưa có nội dung.</p>
            )}
            {article.images
              .filter((image) => !placed.has(image.id))
              .map((image) => (
                <figure className={styles.storyCover} key={image.id}>
                  <img
                    src={knowledgeImageHref(image.id)}
                    alt=""
                    loading="lazy"
                  />
                </figure>
              ))}
            {article.sources.trim() && (
              <section id="nguon-tham-khao" className={styles.references}>
                <h2>Nguồn tham khảo</h2>
                <Markdown
                  skipHtml
                  remarkPlugins={[remarkBreaks]}
                  disallowedElements={["img"]}
                >
                  {article.sources}
                </Markdown>
              </section>
            )}
          </div>
        </article>
        <aside className={styles.storyAside}>
          {(headings.length > 0 || article.sources.trim()) && (
            <section>
              <h2>Nội dung bài viết</h2>
              <nav aria-label="Mục lục bài viết">
                <ul>
                  {headings.map((item) => (
                    <li key={item.id}>
                      <a href={"#" + item.id}>{item.label}</a>
                    </li>
                  ))}
                  {article.sources.trim() && (
                    <li>
                      <a href="#nguon-tham-khao">Nguồn tham khảo</a>
                    </li>
                  )}
                </ul>
              </nav>
            </section>
          )}
          {related.length > 0 && (
            <section>
              <h2>Bài viết liên quan</h2>
              <ul>
                {related.map((item) => (
                  <li key={item.id}>
                    <Link href={knowledgeHref(item.articleCode)}>
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!preview && (
            <section className={styles.asideCta}>
              <h2>Khám phá thêm cùng À Point</h2>
              <Link href="/knowledge">Quay lại Kiến thức</Link>
              <Link href="/meal-kits">Xem thực đơn À Point →</Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
