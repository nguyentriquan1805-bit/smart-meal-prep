import Link from "next/link";
import { editorialImages } from "./about-editorial-images";
import SloganMarquee from "./SloganMarquee";
import ScrollReveal from "./ScrollReveal";
import styles from "./AboutPoint.module.css";

const principles = [
  {
    number: "01",
    title: "Đúng định lượng",
    text: "Nguyên liệu chia theo khẩu phần, gia vị cân đong sẵn. Vừa đủ dùng, đỡ phải ước lượng hay lo mua dư.",
    art: editorialImages.principle01,
  },
  {
    number: "02",
    title: "Đúng khẩu vị và nhịp sống",
    text: "Thích tự chọn món, chọn gói phối sẵn hay cần gợi ý thực đơn cả tuần? À Point có những lựa chọn để bạn tìm được cách ăn uống phù hợp với mình.",
    art: editorialImages.principle02,
  },
  {
    number: "03",
    title: "Đúng chuẩn tươi sạch và cân đối",
    text: "Nguyên liệu được lựa chọn, sơ chế và đóng gói cẩn thận. Thông tin năng lượng và dinh dưỡng của từng món cũng được thể hiện rõ ràng.",
    art: editorialImages.principle03,
  },
  {
    number: "04",
    title: "Đúng lúc bạn cần",
    text: "Từ đi chợ đến sơ chế đã có tụi mình chuẩn bị trước. Bạn chỉ cần mở nguyên liệu, xem hướng dẫn và bắt đầu vào bếp.",
    art: editorialImages.principle04,
  },
] as const;

function ChapterIndex({
  number,
  label,
  reverse = false,
}: {
  number: string;
  label: string;
  reverse?: boolean;
}) {
  return (
    <div
      className={`${styles.chapterIndex} ${reverse ? styles.chapterIndexReverse : ""}`}
    >
      <span className={styles.chapterLabel}>
        <span className={styles.dot} aria-hidden="true" />
        Chương {number} · {label}
      </span>
      <span
        className={`font-patriot ${styles.chapterNumber}`}
        aria-hidden="true"
      >
        {number}
      </span>
    </div>
  );
}

type FrameVariant = "classic" | "arch" | "postcard";

function LeafCorner({ className }: { className: string }) {
  return (
    <svg
      className={className}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 14C3 7.5 7.5 3 14 3C14 9.5 9.5 14 3 14Z"
        stroke="#165B33"
        strokeWidth="1.4"
        fill="#F7F2E6"
      />
      <path
        d="M3 14C6.5 10.5 10 7 14 3"
        stroke="#165B33"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path
        d="M11 8.5C13.5 6.5 16.5 6 19 6.5C17.5 9.5 15 11 11.5 11"
        stroke="#165B33"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EditorialImageFrame({
  art,
  variant,
  className,
  priority = false,
}: {
  art: { src: string; alt: string };
  variant: FrameVariant;
  className: string;
  priority?: boolean;
}) {
  const variantClass =
    variant === "classic"
      ? styles.frameClassic
      : variant === "arch"
        ? styles.frameArch
        : styles.framePostcard;

  return (
    <figure className={`${styles.figure} ${styles.editorialFrame} ${variantClass} ${className}`}>
      <div className={styles.frameInner}>
        <div className={styles.frameMedia}>
          <img
            src={art.src}
            alt={art.alt}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
          />
        </div>
        {variant === "classic" && (
          <div className={styles.classicInset} aria-hidden="true">
            <LeafCorner className={`${styles.leafCorner} ${styles.cornerTL}`} />
            <LeafCorner className={`${styles.leafCorner} ${styles.cornerTR}`} />
            <LeafCorner className={`${styles.leafCorner} ${styles.cornerBL}`} />
            <LeafCorner className={`${styles.leafCorner} ${styles.cornerBR}`} />
          </div>
        )}
        {variant === "postcard" && (
          <>
            <span className={`${styles.photoCorner} ${styles.cornerTL}`} aria-hidden="true" />
            <span className={`${styles.photoCorner} ${styles.cornerTR}`} aria-hidden="true" />
            <span className={`${styles.photoCorner} ${styles.cornerBL}`} aria-hidden="true" />
            <span className={`${styles.photoCorner} ${styles.cornerBR}`} aria-hidden="true" />
          </>
        )}
      </div>
    </figure>
  );
}

function Illustration({
  art,
  className,
  priority = false,
}: {
  art: { src: string; alt: string };
  className: string;
  priority?: boolean;
}) {
  return (
    <figure className={`${styles.figure} ${className}`}>
      <img
        src={art.src}
        alt={art.alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
      />
    </figure>
  );
}

export default function AboutPoint() {
  return (
    <article className={styles.about}>
      <section className={styles.pageHero} aria-labelledby="about-hero">
        <ScrollReveal variant="hero" className={`ap-wrap ${styles.pageHeroInner}`}>
          <svg
            className={styles.pageHeroMark}
            width="48"
            height="48"
            viewBox="0 0 96 96"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="48"
              cy="48"
              r="44"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="3 5"
              opacity=".45"
            />
            <path
              d="M48 2v6m0 80v6M2 48h6m80 0h6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity=".55"
            />
            <circle
              cx="48"
              cy="48"
              r="28"
              stroke="var(--color-green)"
              strokeWidth="8"
            />
            <circle cx="48" cy="48" r="10.5" fill="var(--color-red)" />
          </svg>
          <div className={styles.pageHeroCopy}>
            <h1
              id="about-hero"
              className={`ap-display-lg ${styles.pageHeroTitle}`}
            >
              Về{" "}
              <span className={`font-patriot ${styles.pageHeroBrand}`}>
                À Po<span className={styles.pageHeroBrandI}>i</span>nt
              </span>
            </h1>
            <p className={styles.pageHeroTagline}>
              The art of getting everything just right.
            </p>
            <p className={styles.pageHeroLead}>
              Từ cách chọn món đến từng phần nguyên liệu được chuẩn bị, À Point
              tin rằng một bữa ăn ngon bắt đầu từ những điều vừa vặn.
            </p>
          </div>
        </ScrollReveal>
      </section>

      <section
        className={`${styles.chapter} ${styles.beginning}`}
        aria-labelledby="about-beginning"
      >
        <div className="ap-wrap">
          <ChapterIndex number="01" label="Khởi đầu" />
          <div className={`${styles.spread} ${styles.copyFirst}`}>
            <ScrollReveal className={styles.story}>
              <h2
                id="about-beginning"
                className={`ap-display-lg ${styles.heroHeading}`}
              >
                Bữa ăn bắt đầu trước khi bật bếp.
              </h2>
              <svg
                className={styles.underline}
                width="144"
                height="10"
                viewBox="0 0 160 12"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M2 7C24 2 46 11 68 6C90 1 112 10 134 5C144 3 152 4 158 6"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
              <div className={styles.prose}>
                <p>
                  Bạn có bao giờ muốn tự nấu một bữa thật ngon, nhưng nghĩ đến
                  chuyện chọn món, đi chợ, rửa rau, cắt thịt rồi chuẩn bị đủ thứ
                  lại thấy hơi ngại?
                </p>
                <p className={styles.lead}>
                  Đôi khi, điều khiến chúng ta ngại vào bếp không phải chuyện
                  nấu nướng, mà là những việc phải làm trước đó. À Point ra đời
                  để gỡ bớt những công đoạn ấy, để bạn vẫn được tự tay nấu món
                  mình thích mà không phải chuẩn bị mọi thứ từ đầu.
                </p>
              </div>
            </ScrollReveal>
            <ScrollReveal variant="image" delay={0.15}>
              <EditorialImageFrame
                art={editorialImages.preparation}
                variant="classic"
                className={styles.prepArt}
                priority
              />
            </ScrollReveal>
          </div>
        </div>
      </section>

      <section
        className={`${styles.chapter} ${styles.nameChapter}`}
        aria-labelledby="about-name"
      >
        <div className="ap-wrap">
          <ChapterIndex number="02" label="Tên gọi" reverse />
          <div className={`${styles.spread} ${styles.artFirst}`}>
            <ScrollReveal className={styles.wordmarkGroup}>
              <svg
                className={styles.dictionaryMark}
                width="72"
                height="72"
                viewBox="0 0 84 84"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="42"
                  cy="42"
                  r="39"
                  stroke="currentColor"
                  strokeDasharray="3 4"
                  opacity=".55"
                />
                <path
                  d="M42 1v5m0 72v5M1 42h5m72 0h5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <circle
                  cx="42"
                  cy="42"
                  r="26"
                  stroke="var(--color-green)"
                  strokeWidth="8"
                />
                <circle cx="42" cy="42" r="10" fill="var(--color-red)" />
              </svg>
              <div>
                <p className={`font-patriot ${styles.wordmark}`}>
                  À PO<span className={styles.wordmarkI}>I</span>NT
                </p>
                <div className={styles.definition}>
                  <span className={styles.pronunciation}>/a pwɛ̃/</span>
                  <span className={styles.definitionDot} aria-hidden="true" />
                  <span>Độ chín vừa ý · Đúng thời điểm</span>
                </div>
              </div>
            </ScrollReveal>
            <ScrollReveal className={styles.story} delay={0.1}>
              <h2 id="about-name" className={`ap-display-lg ${styles.heading}`}>
                À Point: Một cái tên, nhiều điều vừa vặn.
              </h2>
              <div className={styles.prose}>
                <p>
                  Trong tiếng Pháp, <em lang="fr">à point</em> thường được dùng
                  để nói về một món ăn đạt đến độ chín vừa ý. Còn{" "}
                  <em lang="fr">à point nommé</em> gợi đến ý nghĩa đúng lúc,
                  đúng thời điểm.
                </p>
                <p>
                  Tụi mình thích sự vừa vặn ấy. Bởi một bữa ăn cũng cần đúng
                  khẩu vị, đúng lượng nguyên liệu, phù hợp với ngân sách và thời
                  gian của mỗi người.
                </p>
                <p>
                  Đó cũng là cách À Point muốn làm mọi thứ: chuẩn bị vừa đủ,
                  không dư thừa, không cầu kỳ hơn mức cần thiết.
                </p>
              </div>
            </ScrollReveal>
          </div>
        </div>
        <ScrollReveal variant="fade" className={styles.nameMarquee}>
          <SloganMarquee
            messages={[
              "KHÔNG CẦN NHIỀU HƠN. CHỈ CẦN ĐÚNG HƠN.",
              "KHÔNG CẦN NHIỀU HƠN. CHỈ CẦN ĐÚNG HƠN.",
              "KHÔNG CẦN NHIỀU HƠN. CHỈ CẦN ĐÚNG HƠN.",
              "KHÔNG CẦN NHIỀU HƠN. CHỈ CẦN ĐÚNG HƠN.",
            ]}
          />
        </ScrollReveal>
      </section>

      <section
        className={`${styles.chapter} ${styles.mealKitChapter}`}
        aria-labelledby="about-meal-kits"
      >
        <div className="ap-wrap">
          <ChapterIndex number="03" label="Hướng đi Meal Kit" />
          <div className={`${styles.spread} ${styles.copyFirst}`}>
            <ScrollReveal className={styles.story}>
              <h2
                id="about-meal-kits"
                className={`ap-display-lg ${styles.heading}`}
              >
                Vì sao lại là meal kit?
              </h2>
              <div className={styles.prose}>
                <p>
                  À Point không giao món ăn đã nấu sẵn để bạn chỉ cần mở hộp ra
                  là dùng ngay. Tụi mình chuẩn bị nguyên liệu tươi, sơ chế và
                  chia phần theo từng món để bạn tự nấu tại nhà.
                </p>
                <p>
                  Bởi tụi mình nghĩ, tiện lợi không có nghĩa là phải bỏ đi niềm
                  vui nấu ăn. Bạn vẫn được chọn món, nêm nếm theo khẩu vị và tự
                  tay hoàn thiện bữa ăn của mình. Chỉ là không còn phải bắt đầu
                  bằng một chuyến đi chợ hay hàng loạt công đoạn chuẩn bị.
                </p>
              </div>
            </ScrollReveal>
            <ScrollReveal variant="image" delay={0.15}>
              <EditorialImageFrame
                art={editorialImages.mealKit}
                variant="arch"
                className={styles.mealKitArt}
              />
            </ScrollReveal>
          </div>
        </div>
        <ScrollReveal variant="fade" className={styles.greenBand}>
          <div className={`ap-wrap ${styles.statement}`}>
            <span className={styles.dot} aria-hidden="true" />
            <p>À Point không nấu thay bạn. Tụi mình lo phần chuẩn bị!</p>
          </div>
        </ScrollReveal>
      </section>

      <section
        className={`${styles.chapter} ${styles.principlesChapter}`}
        aria-labelledby="about-principles"
      >
        <div className="ap-wrap">
          <ChapterIndex number="04" label="Bốn điều luôn giữ đúng" reverse />
          <ScrollReveal className={styles.principlesIntro}>
            <h2
              id="about-principles"
              className={`ap-display-lg ${styles.heading}`}
            >
              Bốn điều tụi mình luôn giữ đúng.
            </h2>
            <p>
              Với À Point, sự chỉn chu nằm trong những điều tưởng chừng rất nhỏ:
            </p>
          </ScrollReveal>
          <div className={styles.principlesGrid}>
            {principles.map(({ number, title, text, art }, idx) => (
              <ScrollReveal
                key={number}
                className={styles.principle}
                delay={idx * 0.1}
              >
                <Illustration
                  art={art}
                  className={styles.principleArt}
                />
                <div className={styles.principleCopy}>
                  <span
                    className={`font-patriot ${styles.principleNumber}`}
                    aria-hidden="true"
                  >
                    <b>{number}</b>
                    <span />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      <section
        className={`${styles.chapter} ${styles.closing}`}
        aria-labelledby="about-closing"
      >
        <div className="ap-wrap">
          <ChapterIndex number="05" label="Cùng nhau vào bếp" />
          <div className={`${styles.spread} ${styles.artFirst}`}>
            <ScrollReveal variant="image" delay={0.15}>
              <EditorialImageFrame
                art={editorialImages.familyTable}
                variant="postcard"
                className={styles.tableArt}
              />
            </ScrollReveal>
            <ScrollReveal className={styles.story}>
              <h2
                id="about-closing"
                className={`ap-display-lg ${styles.heading}`}
              >
                Còn bạn, hôm nay muốn nấu món gì?
              </h2>
              <div className={styles.prose}>
                <p>
                  Không phải ngày nào chúng ta cũng có thời gian để chuẩn bị một
                  bữa ăn thật tươm tất. Nhưng chỉ cần bớt đi vài công đoạn, việc
                  tự nấu ở nhà đã dễ bắt đầu hơn nhiều.
                </p>
                <p>
                  À Point mong được góp mặt trong những bữa ăn vừa hợp khẩu vị,
                  vừa hợp với nhịp sống của bạn.
                </p>
              </div>
              <div className={styles.signoff}>
                <span className={styles.brandMark} aria-hidden="true" />
                <div>
                  <p className={styles.signoffTitle}>
                    À Point – Chuẩn từng phần, chất từng bữa.
                  </p>
                  <p className={styles.signoffSlogan} lang="en">
                    Everything, at the right point.
                  </p>
                </div>
              </div>
              <div className={styles.actions}>
                <Link className="ap-btn-primary" href="/meal-kits">
                  Khám phá thực đơn tuần
                </Link>
                <Link className="ap-btn-secondary" href="/planner">
                  Lên thực đơn tuần cho tôi
                </Link>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>
    </article>
  );
}
