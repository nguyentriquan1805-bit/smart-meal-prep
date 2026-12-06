import type { Order } from "./types";

export const HELP_CENTER = "/help-center";
export const HELP_REQUEST = `${HELP_CENTER}/request`;
export const COOKING_GUIDES = "/account?tab=guides";

export type HelpOrder = Pick<Order, "id"> & {
  deliveries: Pick<
    Order["deliveries"][number],
    "id" | "day" | "shift" | "delivery_window"
  >[];
  meals: Pick<
    Order["snapshot"]["meals"][number],
    "id" | "name" | "deliveryId" | "deliveryDay" | "shift"
  >[];
};

export const helpTopics = [
  {
    id: "dat-hang",
    title: "Đặt hàng & À Point gợi ý",
    description: "Chọn món, lên lịch nấu, dùng thực đơn cá nhân hóa.",
    icon: "bag",
  },
  {
    id: "giao-nhan",
    title: "Giao nhận",
    description: "Khu vực giao, lịch nhận và xử lý khi giao trễ.",
    icon: "truck",
  },
  {
    id: "doi-lich",
    title: "Đổi lịch & hủy đơn",
    description: "Giờ chốt và các thay đổi có thể thực hiện.",
    icon: "calendar",
  },
  {
    id: "su-co",
    title: "Sự cố & hoàn tiền",
    description: "Giao sai, thiếu nguyên liệu, hư hỏng và hoàn tiền.",
    icon: "support",
  },
  {
    id: "an-toan",
    title: "Nguyên liệu & an toàn thực phẩm",
    description: "Bảo quản, dị ứng, tiếp xúc chéo và hướng dẫn nấu.",
    icon: "leaf",
  },
  {
    id: "tai-khoan",
    title: "Thanh toán & tài khoản",
    description: "Thanh toán, ưu đãi, đăng nhập và dữ liệu cá nhân.",
    icon: "card",
  },
] as const;

type HelpTopic = (typeof helpTopics)[number];
type HelpArticle = {
  id: string;
  topic: HelpTopic["id"];
  title: string;
  summary: string;
  keywords: string;
  paragraphs: string[];
  action?: { href: string; label: string };
};

export const helpArticles: HelpArticle[] = [
  {
    id: "thieu-nguyen-lieu",
    topic: "su-co",
    title: "Hộp meal kit của tôi bị thiếu nguyên liệu",
    summary:
      "Mở Chi tiết đơn hàng để báo nguyên liệu hoặc gói gia vị bị thiếu và chọn đúng lượt giao.",
    keywords:
      "thiếu nguyên liệu thiếu gia vị thiếu sốt giao sai món thiếu phần",
    paragraphs: [],
  },
  {
    id: "video-mo-hop",
    topic: "su-co",
    title: "Tôi có cần quay video mở hộp để báo sự cố không?",
    summary:
      "Video mở hộp là tùy chọn. Mã đơn, lượt giao và mô tả sự cố giúp bếp đối chiếu.",
    keywords: "thiếu nguyên liệu bằng chứng quay phim ảnh tem nhãn 24 giờ",
    paragraphs: [
      "Bạn có thể gửi mã đơn, lượt giao, tên món và mô tả sự cố. Ảnh sản phẩm hoặc nhãn gói hàng nếu có sẽ hỗ trợ xác minh. Video mở hộp là tùy chọn.",
      "Nếu chưa nhận được hàng, bếp kiểm tra thông tin bàn giao. Bạn có thể gửi yêu cầu với mã đơn và lượt giao liên quan.",
    ],
    action: { href: "/orders", label: "Xem đơn hàng của tôi" },
  },
  {
    id: "thoi-gian-hoan-tien",
    topic: "su-co",
    title: "Sau khi được duyệt, bao lâu tôi nhận được tiền hoàn?",
    summary:
      "Thời gian nhận tiền phụ thuộc phương thức thanh toán và đơn vị xử lý giao dịch.",
    keywords: "thiếu nguyên liệu hoàn tiền hoàn khoản giao sai",
    paragraphs: [
      "Bếp đặt mục tiêu thực hiện hoặc gửi lệnh hoàn tiền trong 1–3 ngày làm việc sau khi yêu cầu được phê duyệt. Thời gian tiền về tài khoản còn tùy đơn vị thanh toán.",
      "Sau khi duyệt, thời gian dự kiến là 1–3 ngày làm việc với chuyển khoản ngân hàng, ví điện tử và đơn COD đã thanh toán được hoàn qua chuyển khoản. Với thẻ tín dụng hoặc thẻ ghi nợ, thời gian dự kiến khoảng 7–14 ngày làm việc, tùy ngân hàng và cổng thanh toán.",
      "Nếu vượt thời gian dự kiến, bạn có thể gửi yêu cầu để bếp kiểm tra và cập nhật tiến độ.",
    ],
  },
  {
    id: "bao-bi-va-do-tuoi",
    topic: "an-toan",
    title: "Bao bì hư hỏng hoặc nguyên liệu không đạt độ tươi",
    summary:
      "Mở đơn hàng và báo tình trạng bao bì hoặc nguyên liệu để bếp kiểm tra.",
    keywords: "thiếu nguyên liệu dập hỏng rò rỉ hết hạn bảo quản tem nhãn",
    paragraphs: [
      "Mở Chi tiết đơn hàng, chọn Báo sự cố và mô tả tình trạng sản phẩm. Ghi rõ món và lượt giao bị ảnh hưởng.",
      "Nếu bao bì hỏng ảnh hưởng đến sản phẩm, bếp xem xét đổi hoặc hoàn tiền sau khi xác minh. Với nguyên liệu hư hỏng hoặc hết hạn, bếp kiểm tra cả lô liên quan để xử lý.",
    ],
    action: { href: "/orders", label: "Mở đơn hàng để báo sự cố" },
  },
  {
    id: "doi-lich-nhan",
    topic: "doi-lich",
    title: "Tôi có thể đổi lịch nhận hoặc hủy đơn như thế nào?",
    summary:
      "Mở Chi tiết đơn hàng và kiểm tra thời điểm chốt của từng lượt giao.",
    keywords: "đổi lịch nhận hủy đơn giờ chốt đổi địa chỉ đổi khung giờ",
    paragraphs: [
      "Vào Đơn hàng, mở Chi tiết đơn và xem giờ chốt của từng lượt giao. Trước giờ chốt, bạn có thể yêu cầu đổi lịch trong phạm vi khả năng cung ứng hoặc hủy phần đơn còn đủ điều kiện.",
      "Sau giờ chốt, gửi yêu cầu từ đơn hàng để bếp xem xét theo tiến độ sơ chế, đóng gói hoặc giao hàng. Với gói tuần, quyền đổi hoặc hủy được xác định riêng theo từng lượt giao.",
    ],
    action: { href: "/orders", label: "Chọn đơn để đổi lịch hoặc hủy" },
  },
  {
    id: "giao-hang-tre",
    topic: "giao-nhan",
    title: "Tôi cần làm gì khi giao trễ hoặc chưa nhận hàng?",
    summary:
      "Kiểm tra khung giờ ở Chi tiết đơn rồi báo lượt giao bị ảnh hưởng.",
    keywords: "giao trễ chưa nhận lịch giao ca trưa ca tối giao nhận",
    paragraphs: [
      "Mở Đơn hàng để kiểm tra trạng thái và khung giờ của lượt giao. Nếu chưa nhận được hàng, chọn Báo sự cố và nêu rõ lượt giao. Bếp sẽ đối chiếu thông tin bàn giao.",
      "Đơn chưa giao có thể được giao lại miễn phí hoặc hoàn tiền phần chưa giao. Nếu giao trễ làm mất mục đích sử dụng, bếp xem xét phương án phù hợp theo tình huống.",
    ],
    action: { href: "/orders", label: "Xem lịch nhận hàng" },
  },
  {
    id: "chon-mon-va-meal-planner",
    topic: "dat-hang",
    title: "Chọn meal kit hoặc lên thực đơn cá nhân hóa",
    summary: "Xem món mở bán hoặc nhận gợi ý bữa ăn theo khẩu vị của bạn.",
    keywords: "đặt hàng món lẻ gói tuần khẩu phần meal planner",
    paragraphs: [
      "Vào Thực đơn tuần này để chọn món đang mở bán, hoặc vào Gói ăn theo tuần để duyệt các gói.",
      "Với À Point gợi ý, bạn nhận thực đơn dựa trên thông tin đã cung cấp. Bạn có thể mua meal kit thông thường mà không cần tạo hồ sơ dinh dưỡng.",
    ],
    action: { href: "/planner", label: "Mở À Point gợi ý" },
  },
  {
    id: "huong-dan-nau",
    topic: "an-toan",
    title: "Xem hướng dẫn nấu và bảo quản ở đâu?",
    summary:
      "Mở kho hướng dẫn nấu trong Tài khoản để tra cứu theo tên món hoặc mã QR.",
    keywords: "công thức hướng dẫn nấu bảo quản mã qr tem",
    paragraphs: [
      "Mở Tài khoản, vào Kho hướng dẫn nấu ăn & Bảo quản theo QR, rồi tìm bằng tên món hoặc mã bao bì. Kho này hiển thị các công thức từ đơn của bạn.",
      "Khi nhận hộp, kiểm tra nhãn, hạn sử dụng và làm theo hướng dẫn dành cho từng nguyên liệu.",
    ],
    action: { href: COOKING_GUIDES, label: "Xem hướng dẫn nấu" },
  },
  {
    id: "thanh-toan-tai-khoan",
    topic: "tai-khoan",
    title: "Kiểm tra thanh toán và thông tin tài khoản",
    summary:
      "Tra cứu trạng thái thanh toán ở Chi tiết đơn hoặc cập nhật thông tin trong Tài khoản.",
    keywords: "thanh toán tài khoản đăng nhập thu trùng ưu đãi dữ liệu cá nhân",
    paragraphs: [
      "Mở Chi tiết đơn hàng để kiểm tra trạng thái thanh toán. Nếu bị thu sai hoặc thu trùng, gửi yêu cầu kèm mã đơn để bếp đối chiếu khoản thu.",
      "Bạn có thể cập nhật thông tin liên hệ trong Tài khoản. Khi mô tả sự cố, hãy giữ riêng mật khẩu, mã PIN và mã OTP.",
    ],
    action: { href: "/account", label: "Mở Tài khoản" },
  },
];

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function findHelpArticles(query: string) {
  const phrase = normalize(query);
  if (!phrase) return [];
  const terms = phrase.split(" ");
  return helpArticles
    .map((article) => {
      const title = normalize(article.title);
      const keywords = normalize(article.keywords);
      const topic = normalize(
        helpTopics.find((item) => item.id === article.topic)?.title ?? "",
      );
      const index = new Set(
        `${title} ${keywords} ${topic} ${normalize(article.summary)}`.split(
          " ",
        ),
      );
      return {
        article,
        score: terms.every((term) => index.has(term))
          ? 1 +
            Number(title.includes(phrase)) * 4 +
            Number(keywords.includes(phrase)) * 2 +
            Number(topic.includes(phrase))
          : 0,
      };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ article }) => article);
}
