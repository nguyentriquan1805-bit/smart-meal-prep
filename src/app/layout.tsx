import type { Metadata } from "next";
import "./globals.css";
import "./quiz.css";
import "./kitchen.css";
export const metadata: Metadata = {
  title: {
    default: "À POINT — Chuẩn từng phần, chất từng bữa.",
    template: "%s · À POINT",
  },
  description:
    "Từ thực đơn hợp khẩu vị đến nguyên liệu được sơ chế và định lượng sẵn, À POINT giúp bạn bớt đi những công đoạn chuẩn bị mà vẫn giữ trọn niềm vui tự tay nấu nướng.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
