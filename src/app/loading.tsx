import { APointLoader } from "@/components/ui";

export default function Loading() {
  return (
    <div className="ap-page-loader">
      <APointLoader size="lg" tone="green" label="Đang tải trang…" />
    </div>
  );
}
