import type { Metadata } from "next";
import "@fontsource/lora/vietnamese-600.css";
import "@fontsource/lora/latin-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-500.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-700.css";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/latin-500.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "@fontsource/be-vietnam-pro/latin-700.css";
import "./globals.css";
import "./quiz.css";
import "./kitchen.css";
export const metadata: Metadata = {
  title: {
    default: "Smart Meal-Prep · Bữa nhà, nguyên liệu đã chuẩn bị",
    template: "%s · Smart Meal-Prep",
  },
  description:
    "Chọn gói có sẵn hoặc tạo thực đơn theo khẩu vị. Nhận nguyên liệu đã sơ chế, đủ gia vị để tự nấu tại TP.HCM.",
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
