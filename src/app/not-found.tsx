import Link from "next/link";
export default function NotFound() {
  return (
    <main className="container narrow page">
      <h1>Không tìm thấy nội dung</h1>
      <p>Đường dẫn đã hết hạn hoặc tài khoản của bạn không có quyền xem.</p>
      <Link className="btn" href="/">
        Về trang chủ
      </Link>
    </main>
  );
}
