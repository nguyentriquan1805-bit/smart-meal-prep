import Link from "next/link";
import {
  COOKING_GUIDES,
  HELP_CENTER,
  HELP_REQUEST,
  findHelpArticles,
  helpArticles,
  helpTopics,
  type HelpOrder,
} from "@/lib/help-center";
import HelpRequest from "./HelpRequest";
import styles from "./HelpCenter.module.css";

const fastActions = [
  {
    title: "Xem lịch nhận hàng",
    description: "Đơn hàng của tôi",
    href: "/orders",
    icon: "calendar",
  },
  {
    title: "Đổi lịch hoặc hủy đơn",
    description: "Mở chi tiết đơn và xem giờ chốt",
    href: "/orders",
    icon: "edit",
  },
  {
    title: "Xem hướng dẫn nấu",
    description: "Thẻ công thức trong Tài khoản",
    href: COOKING_GUIDES,
    icon: "book",
  },
] as const;

const iconPaths: Record<string, string> = {
  calendar: "M4 6h16v14H4z M8 3v6m8-6v6 M4 11h16",
  edit: "M4 11V5h13v5 M4 11h10 M4 11v9h6 M12 19l1-4 6-6 3 3-6 6-4 1Z",
  book: "M12 5c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v14",
  bag: "M5 8h14l1 12H4L5 8Zm4 1V6a3 3 0 0 1 6 0v3",
  truck:
    "M3 6h11v11H3z M14 10h4l3 3v4h-7 M8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm9 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  support:
    "M4 13v-2a8 8 0 0 1 16 0v2m-16 0h3v5H4v-5Zm13 0h3v5h-3v-5Zm3 5c0 2-2 3-5 3h-2",
  leaf: "M20 4C9 3 3 8 5 15c2 6 14 4 15-11ZM4 20c3-5 6-8 11-11",
  card: "M3 6h18v12H3z M3 10h18 M6 15h4",
  search: "M15.5 10.5a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM14 14l5 5",
};

function HelpIcon({ name }: { name: string }) {
  return (
    <span className={styles.icon} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={iconPaths[name]} />
      </svg>
    </span>
  );
}

const hrefFor = (id: string) => `${HELP_CENTER}/${id}`;
const searchHref = (query: string) =>
  `${HELP_CENTER}/search?q=${encodeURIComponent(query)}`;
const topicHref = (id: string) => `${HELP_CENTER}?topic=${id}#topic-articles`;
const articleTopic = (article: (typeof helpArticles)[number]) =>
  helpTopics.find((topic) => topic.id === article.topic)!;
const arrow = <span aria-hidden="true">→</span>;

function SearchBox({ query = "" }: { query?: string }) {
  return (
    <form action={hrefFor("search")} className={styles.search} role="search">
      <HelpIcon name="search" />
      <input
        type="search"
        name="q"
        defaultValue={query}
        maxLength={160}
        required
        aria-label="Tìm kiếm bài viết trợ giúp"
        placeholder="Tìm về lịch giao, nguyên liệu, hoàn tiền…"
      />
      <button className={styles.primary} type="submit">
        Tìm kiếm
      </button>
    </form>
  );
}

function Breadcrumb({ topic }: { topic?: (typeof helpTopics)[number] }) {
  return (
    <nav className={styles.breadcrumb} aria-label="Đường dẫn">
      <Link href={HELP_CENTER}>Trung tâm trợ giúp</Link>
      {topic && (
        <>
          <span aria-hidden="true">/</span>
          <Link href={topicHref(topic.id)}>{topic.title}</Link>
        </>
      )}
    </nav>
  );
}

function SupportLinks() {
  return (
    <div className={styles.actions}>
      <Link className={styles.primary} href={HELP_REQUEST}>
        Gửi yêu cầu hỗ trợ
      </Link>
      <Link className={styles.underlined} href="/orders">
        Xem đơn hàng của tôi
      </Link>
    </div>
  );
}

function HelpHome({ selectedTopic }: { selectedTopic?: string }) {
  const topic =
    helpTopics.find((item) => item.id === selectedTopic) ?? helpTopics[3];
  const faq = [
    ["Tôi có thể đổi lịch nhận đơn không?", hrefFor("doi-lich-nhan")],
    ["Tôi cần làm gì khi giao trễ?", hrefFor("giao-hang-tre")],
    ["Hộp meal kit của tôi bị thiếu nguyên liệu", hrefFor("thieu-nguyen-lieu")],
    [
      "Tôi có cần quay video mở hộp không?",
      `${hrefFor("thieu-nguyen-lieu")}#video-rule`,
    ],
    [
      "Sau khi được duyệt, bao lâu tôi nhận được tiền hoàn?",
      hrefFor("thoi-gian-hoan-tien"),
    ],
  ];
  return (
    <>
      <section className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>Trung tâm trợ giúp À POINT</p>
          <h1>À Point có thể giúp gì cho bạn?</h1>
          <SearchBox />
          <div className={styles.suggestions}>
            <span>Gợi ý nhanh:</span>
            {["Đổi lịch nhận", "Thiếu nguyên liệu", "Hoàn tiền"].map(
              (query) => (
                <Link href={searchHref(query)} key={query}>
                  {query}
                </Link>
              ),
            )}
          </div>
        </div>
        <img
          src="/images/pillar-04.jpeg"
          alt="Minh họa hộp meal kit với nguyên liệu tươi và gia vị"
          width={1200}
          height={896}
        />
      </section>
      <section aria-labelledby="help-fast">
        <div className={styles.sectionHeading}>
          <h2 id="help-fast">Tự thao tác nhanh</h2>
          <p>Chỉ cần đăng nhập khi xem đơn hàng hoặc tài khoản.</p>
        </div>
        <div className={styles.grid}>
          {fastActions.map((action) => (
            <Link
              className={styles.shortcut}
              href={action.href}
              key={action.title}
            >
              <HelpIcon name={action.icon} />
              <div>
                <strong>{action.title}</strong>
                <p>{action.description}</p>
              </div>
              {arrow}
            </Link>
          ))}
        </div>
      </section>
      <section
        className={styles.ruled}
        id="topics"
        aria-labelledby="help-topics"
      >
        <div className={styles.sectionHeading}>
          <h2 id="help-topics">Khám phá theo chủ đề</h2>
        </div>
        <div className={styles.grid}>
          {helpTopics.map((item) => (
            <Link
              className={styles.topic}
              href={topicHref(item.id)}
              key={item.id}
              aria-current={item.id === topic.id ? "true" : undefined}
            >
              <HelpIcon name={item.icon} />
              <div>
                <strong>{item.title}</strong>
                <p>{item.description}</p>
              </div>
              {arrow}
            </Link>
          ))}
        </div>
      </section>
      <section
        className={styles.panel}
        id="topic-articles"
        aria-labelledby="help-topic-articles"
      >
        <div className={styles.sectionHeading}>
          <h2 id="help-topic-articles">Bài viết trong chủ đề</h2>
          <p>{topic.title}</p>
        </div>
        <ul className={styles.rows}>
          {helpArticles
            .filter((article) => article.topic === topic.id)
            .map((article) => (
              <li key={article.id}>
                <Link href={hrefFor(article.id)}>
                  {article.title}
                  {arrow}
                </Link>
              </li>
            ))}
        </ul>
      </section>
      <section className={styles.ruled} aria-labelledby="help-faq">
        <div className={styles.sectionHeading}>
          <h2 id="help-faq">Câu hỏi thường gặp</h2>
        </div>
        <ul className={styles.rows}>
          {faq.map(([label, href]) => (
            <li key={label}>
              <Link href={href}>
                {label}
                {arrow}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.callout}>
        <div>
          <h2>Bạn vẫn cần hỗ trợ?</h2>
          <p>
            Gửi yêu cầu kèm mã đơn hàng hoặc kiểm tra trạng thái lượt giao trong
            tài khoản.
          </p>
        </div>
        <SupportLinks />
      </section>
    </>
  );
}

function HelpSearch({ query }: { query: string }) {
  const results = findHelpArticles(query);
  return (
    <>
      <Breadcrumb />
      <header className={styles.searchHeader}>
        <h1>
          {query ? (
            <>Kết quả tìm kiếm cho “{query}”</>
          ) : (
            "Tìm kiếm bài viết trợ giúp"
          )}
        </h1>
        <SearchBox query={query} />
        <p>{results.length} kết quả</p>
      </header>
      {results.length ? (
        <div className={styles.columns}>
          <ul className={styles.results}>
            {results.map((article) => (
              <li key={article.id}>
                <Link href={hrefFor(article.id)}>
                  <div className={styles.resultHeader}>
                    <span className={styles.tag}>
                      {articleTopic(article).title}
                    </span>
                    {arrow}
                  </div>
                  <h2>{article.title}</h2>
                  <p>{article.summary}</p>
                </Link>
              </li>
            ))}
          </ul>
          <aside className={styles.panel}>
            <h2>Không thấy câu trả lời bạn cần?</h2>
            <p>Bạn có thể duyệt các chủ đề chính hoặc gửi yêu cầu hỗ trợ.</p>
            <div className={styles.actions}>
              <Link className={styles.primary} href={HELP_REQUEST}>
                Gửi yêu cầu hỗ trợ
              </Link>
              <Link
                className={styles.underlined}
                href={`${HELP_CENTER}#topics`}
              >
                Duyệt theo chủ đề
              </Link>
            </div>
          </aside>
        </div>
      ) : (
        <section className={styles.empty}>
          <HelpIcon name="search" />
          <h2>Chưa tìm thấy bài viết phù hợp</h2>
          <p>
            Thử từ khóa ngắn hơn như “đổi lịch”, “hoàn tiền” hoặc “bảo quản”.
          </p>
          <div className={styles.actions}>
            <Link className={styles.secondary} href={`${HELP_CENTER}#topics`}>
              Duyệt theo chủ đề
            </Link>
            <Link className={styles.primary} href={HELP_REQUEST}>
              Gửi yêu cầu hỗ trợ
            </Link>
          </div>
        </section>
      )}
    </>
  );
}

const missingSteps = [
  [
    "Mở đơn hàng bị ảnh hưởng và xác định lượt giao, món ăn",
    "Vào Đơn hàng, mở Chi tiết đơn rồi xác định ngày giao, ca và món bị thiếu nguyên liệu hoặc gia vị.",
  ],
  [
    "Chọn “Báo sự cố” trong Chi tiết đơn hàng",
    "Mô tả rõ phần bị thiếu. Mã đơn, lượt giao và thông tin trên nhãn giúp bếp đối chiếu với phiếu đóng gói.",
  ],
  [
    "Video mở hộp là tùy chọn",
    "Bạn nên báo trong vòng 24 giờ kể từ khi nhận hàng nếu lỗi số lượng, chủng loại hoặc bao bì dễ nhận thấy. Nếu phát hiện muộn, bạn vẫn có thể gửi yêu cầu để được xem xét theo tình huống.",
  ],
];

function Article({ article }: { article: (typeof helpArticles)[number] }) {
  const missing = article.id === "thieu-nguyen-lieu";
  const related = missing
    ? helpArticles.filter((item) =>
        ["video-mo-hop", "thoi-gian-hoan-tien"].includes(item.id),
      )
    : helpArticles
        .filter(
          (item) => item.id !== article.id && item.topic === article.topic,
        )
        .slice(0, 3);
  return (
    <>
      <Breadcrumb topic={articleTopic(article)} />
      <div className={styles.columns}>
        <article className={styles.article}>
          <header>
            <span className={styles.tag}>{articleTopic(article).title}</span>
            <h1>{article.title}</h1>
          </header>
          <div className={styles.callout}>
            <div>
              <span className={styles.eyebrow}>Trả lời nhanh</span>
              <p>{article.summary}</p>
            </div>
          </div>
          {missing ? (
            <>
              <h2>Các bước thực hiện</h2>
              <ol className={styles.steps}>
                {missingSteps.map(([title, body], i) => (
                  <li key={title} id={i === 2 ? "video-rule" : undefined}>
                    <span aria-hidden="true">{i + 1}</span>
                    <div>
                      <h3>{title}</h3>
                      <p>{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <section className={styles.policy} id="dieu-khoan">
                <h2>Điều kiện hỗ trợ</h2>
                <p>
                  Thiếu nguyên liệu phụ hoặc gia vị có thể được giao bổ sung
                  miễn phí hoặc hoàn khoản tương ứng nếu bạn đồng ý. Nếu thiếu
                  nguyên liệu chính khiến kit không thể dùng như mô tả, phương
                  án là đổi kit hoặc hoàn toàn bộ số tiền thực trả cho kit đó.
                  Việc giao bổ sung hoặc đổi hộp cần phù hợp với nhu cầu của bạn
                  và được bạn đồng ý.
                </p>
                <p>
                  Vấn đề chất lượng chỉ phát hiện khi mở kit có thể được báo
                  trong thời hạn sử dụng, có xem xét điều kiện bảo quản. Sự cố
                  an toàn thực phẩm, lỗi tiềm ẩn hoặc yêu cầu thực hiện quyền
                  hợp pháp vẫn được tiếp nhận sau các mốc trên. Mốc khuyến nghị
                  không phải căn cứ duy nhất để từ chối quyền lợi hợp pháp.
                </p>
              </section>
            </>
          ) : (
            article.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))
          )}
          <div className={styles.actions}>
            {missing ? (
              <Link className={styles.primary} href="/orders">
                Mở đơn hàng để báo sự cố
              </Link>
            ) : (
              article.action && (
                <Link className={styles.primary} href={article.action.href}>
                  {article.action.label}
                </Link>
              )
            )}
            <Link className={styles.underlined} href={HELP_REQUEST}>
              Gửi yêu cầu hỗ trợ trực tiếp
            </Link>
          </div>
        </article>
        <aside className={styles.sidebar}>
          <section className={styles.panel}>
            <h2>Bài viết liên quan</h2>
            <ul className={styles.rows}>
              {related.map((item) => (
                <li key={item.id}>
                  <Link href={hrefFor(item.id)}>
                    {item.title}
                    {arrow}
                  </Link>
                </li>
              ))}
            </ul>
            <Link className={styles.underlined} href={topicHref(article.topic)}>
              Xem các bài trong chủ đề
            </Link>
          </section>
          {missing && (
            <section className={styles.callout}>
              <div>
                <h2>Lưu ý chính sách</h2>
                <p>
                  Mốc phản hồi và xử lý là mục tiêu phục vụ. Khoản hoàn được
                  thực hiện sau khi yêu cầu được duyệt.
                </p>
                <Link className={styles.underlined} href="#dieu-khoan">
                  Điều 23–25 · Đổi trả và báo sự cố
                </Link>
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

export default function HelpCenter({
  page,
  query = "",
  topic,
  orders = [],
  orderId,
}: {
  page?: string;
  query?: string;
  topic?: string;
  orders?: HelpOrder[];
  orderId?: string;
}) {
  const article = helpArticles.find((item) => item.id === page);
  return (
    <div className={`ap-wrap ${styles.help}`}>
      {page === "search" ? (
        <HelpSearch query={query} />
      ) : page === "request" ? (
        <>
          <Breadcrumb />
          <HelpRequest
            key={orderId ?? "general"}
            orders={orders}
            initialOrderId={orderId}
          />
        </>
      ) : article ? (
        <Article article={article} />
      ) : (
        <HelpHome selectedTopic={topic} />
      )}
    </div>
  );
}
