import Link from "next/link";

export default function AboutPoint() {
  return (
    <article className="ap-wrap ap-section ap-about-page">
      <h1 className="ap-display-lg">Bữa ăn bắt đầu trước khi bật bếp.</h1>
      <p className="ap-body-lg">
        Đằng sau một bữa ăn tự nấu là nhiều công đoạn: chọn món, mua nguyên
        liệu, sơ chế và cân đong từng thành phần. À Point giúp bạn đơn giản hóa
        những bước chuẩn bị ấy, để vẫn giữ trọn niềm vui tự tay nấu nướng.
      </p>
      <blockquote>“Không cần nhiều hơn. Chỉ cần đúng hơn.”</blockquote>
      <section>
        <h2 className="ap-headline-lg">Vừa vặn với bạn</h2>
        <p>
          Chia sẻ khẩu vị, thời gian nấu và nhu cầu của bạn. Chọn gói thực đơn
          phối sẵn hoặc cá nhân hóa lịch ăn từ những món bếp đã duyệt.
        </p>
      </section>
      <section>
        <h2 className="ap-headline-lg">Chuẩn bị từng phần</h2>
        <p>
          Nguyên liệu được sơ chế, chia khẩu phần và đi cùng hướng dẫn nấu. Bạn
          tập trung vào phần vui nhất: tự tay hoàn thiện bữa ăn tại nhà.
        </p>
      </section>
      <Link className="ap-btn-primary" href="/weekly-packs">
        KHÁM PHÁ GÓI ĂN THEO TUẦN
      </Link>
    </article>
  );
}
