"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <main className="container narrow page">
      <h1>Chưa thể tải dữ liệu</h1>
      <p>
        Kiểm tra kết nối cơ sở dữ liệu rồi thử lại. Các lựa chọn đã lưu trên
        server vẫn được giữ.
      </p>
      <button onClick={reset}>Thử lại</button>
    </main>
  );
}
