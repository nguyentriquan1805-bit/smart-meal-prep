import { expect, test, type APIRequestContext } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { addDays, dateLabel, today } from "../../src/lib/domain";

async function apiPost(r: APIRequestContext, path: string, data: object = {}) {
  return r.post("/api/" + path, { data });
}

async function apiOk(r: APIRequestContext, path: string, data: object = {}) {
  const res = await apiPost(r, path, data);
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}

test("My Account: hồ sơ & TDEE đồng bộ Meal Planner, sổ địa chỉ, đặt lại đơn (kiểm thực đơn/tồn/giá), hủy trước cutoff, kho QR công thức, hỗ trợ, đổi & khôi phục mật khẩu", async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  await mkdir("qa/delivery-flow", { recursive: true });
  const ts = Date.now();
  const email = `e2e.account.${ts}@mealprep.vn`;
  const phone = `090${String(ts).slice(-7)}`;

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/auth");
  await page.getByRole("tab", { name: "Tạo tài khoản" }).click();
  await page.getByLabel("Họ tên").fill("Minh Tài Khoản");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill("Mealprep123!");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/orders/);

  // 1. Mở Tài khoản cá nhân từ header dropdown
  await page.getByRole("button", { name: /Tài khoản:/ }).click();
  await page.getByRole("menuitem", { name: "Tài khoản cá nhân" }).click();
  await page.waitForURL(/\/account$/);

  // 1a. Cập nhật thông tin cơ bản & giờ nhận ưu tiên
  await page.getByLabel("Số điện thoại liên hệ").fill(phone);
  await page.getByLabel("Khung giờ trưa ưu tiên").selectOption("10:00-11:00");
  await page.getByRole("button", { name: "Lưu thông tin cá nhân" }).click();
  await expect(
    page.getByText("Đã lưu thông tin cá nhân và khung giờ ưu tiên."),
  ).toBeVisible();

  // 1b. Cập nhật hồ sơ thể chất, mục tiêu, dị ứng & kiểm tra TDEE ước tính
  await page.getByLabel("Chiều cao (cm)").fill("172");
  await page.getByLabel("Cân nặng (kg)").fill("70");
  await page.getByLabel("Mục tiêu dinh dưỡng").selectOption("LOSE");
  await page.getByRole("button", { name: "2 người", exact: true }).click();
  await page.getByRole("button", { name: "Hải sản", exact: true }).click();
  await page
    .getByLabel(/Món hoặc nguyên liệu không thích/)
    .fill("Hành tây, Ngò rí");
  await expect(page.locator(".ap-tdee-box")).toContainText("kcal/ngày");
  await page
    .getByRole("button", { name: "Lưu hồ sơ ăn uống & đồng bộ Meal Planner" })
    .click();
  await expect(
    page.getByText(/Đã cập nhật hồ sơ thể chất & khẩu vị/),
  ).toBeVisible();

  await page.screenshot({
    path: "qa/delivery-flow/05-my-account-1440.png",
    fullPage: true,
  });

  // 2. Sổ địa chỉ TP.HCM + khung giờ nhận ưu tiên
  await page.getByRole("tab", { name: /Sổ địa chỉ/ }).click();
  await page.getByRole("button", { name: "+ Thêm địa chỉ mới" }).click();
  const addrDlg = page.getByRole("dialog");
  await addrDlg.getByLabel("Họ tên người nhận").fill("Minh Tài Khoản");
  await addrDlg.getByLabel("Số điện thoại").fill(phone);
  await addrDlg.getByLabel("Khu vực tại TP.HCM").selectOption("Quận 1");
  await addrDlg.getByLabel("Số nhà và tên đường").fill("123 Hai Bà Trưng");
  await addrDlg
    .getByLabel("Khung giờ nhận hàng ưu tiên (tùy chọn)")
    .selectOption("10:00-11:00");
  await addrDlg.getByRole("button", { name: "Xác nhận địa chỉ" }).click();
  await expect(addrDlg).toBeHidden();
  await expect(page.getByText("123 Hai Bà Trưng")).toBeVisible();

  // 3. Tạo 1 đơn hàng cho ngày mai (fri) để test: ngày nấu dự kiến, đặt lại đơn, kho công thức QR, hỗ trợ, hủy trước cutoff
  const targetDay = addDays(today(), 1);
  const draft = await apiOk(page.request, "drafts/standard", {
    kitId: `menu-${targetDay}-LUNCH`,
    servings: 1,
    startDay: targetDay,
  });
  const order = await apiOk(page.request, `drafts/${draft.id}/confirm`, {
    defaultAddress: {
      label: "Nhà",
      name: "Minh Tài Khoản",
      phone,
      district: "Quận 1",
      street: "123 Hai Bà Trưng",
    },
  });

  // Mở chi tiết đơn /orders/[id]: kiểm tra Ngày giao hàng + Ngày dự kiến nấu + Hỗ trợ + Đặt lại + Hủy
  await page.goto(`/orders/${order.id}`);
  await expect(
    page.getByText(`Ngày giao hàng: ${dateLabel(targetDay)}`).first(),
  ).toBeVisible();
  await expect(
    page.getByText(`Ngày dự kiến nấu: ${dateLabel(targetDay)}`).first(),
  ).toBeVisible();

  // Gửi yêu cầu hỗ trợ gắn đơn hàng
  await page
    .getByRole("button", { name: "Báo cáo sự cố / Hỗ trợ đơn" })
    .click();
  const supDlg = page.getByRole("dialog");
  await supDlg
    .getByLabel("Nhóm sự cố")
    .selectOption("MISSING_SEASONING");
  await supDlg.getByLabel("Tiêu đề ngắn").fill("Thiếu 1 gói sốt ớt");
  await supDlg
    .getByLabel("Mô tả chi tiết")
    .fill("Mở túi kit không thấy gói sốt chấm đi kèm.");
  await supDlg.getByRole("button", { name: "Gửi yêu cầu hỗ trợ" }).click();
  await expect(supDlg).toBeHidden();
  await expect(page.getByText(/Đã gửi yêu cầu hỗ trợ SUP-/)).toBeVisible();

  // Mở Kho hướng dẫn nấu & trang QR /kit/[code]
  await page.goto("/account");
  await page.getByRole("tab", { name: /Kho hướng dẫn nấu/ }).click();
  await expect(page.getByText(/Mã bao bì QR: KIT-/).first()).toBeVisible();
  await page.getByRole("link", { name: "Mở trang QR" }).first().click();
  await page.waitForURL(/\/kit\/KIT-/);
  await expect(page.getByText("Hướng dẫn bảo quản:")).toBeVisible();

  // Mở Reorder từ /account → hiện bản review đối chiếu thực đơn tuần/giá/tồn trước khi chốt mua
  await page.goto("/account");
  await page.getByRole("tab", { name: /Đơn hàng/ }).click();
  await page.getByRole("button", { name: "Đặt lại đơn này" }).first().click();
  const reorderDlg = page.getByRole("dialog");
  await expect(
    reorderDlg.getByText(/đối chiếu đơn cũ với thực đơn tuần hiện tại/i),
  ).toBeVisible();
  await reorderDlg
    .getByRole("button", { name: /Xác nhận đưa .* món vào thanh toán/ })
    .click();
  await page.waitForURL(/\/checkout\/.+/);

  // Hủy đơn trước cutoff trên /orders/[id]
  await page.goto(`/orders/${order.id}`);
  await page.getByRole("button", { name: "Hủy đơn trước giờ chốt" }).click();
  await expect(
    page.getByText("Đơn hàng đã được hủy theo yêu cầu trước giờ chốt đơn."),
  ).toBeVisible();

  // Kiểm tra khóa nút hủy khi bếp đã bắt đầu xử lý đơn khác
  const draft2 = await apiOk(page.request, "drafts/standard", {
    kitId: `menu-${targetDay}-DINNER`,
    servings: 1,
    startDay: targetDay,
  });
  const order2 = await apiOk(page.request, `drafts/${draft2.id}/confirm`, {
    defaultAddress: {
      label: "Nhà",
      name: "Minh Tài Khoản",
      phone,
      district: "Quận 1",
      street: "123 Hai Bà Trưng",
    },
  });
  const staffCtx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await apiOk(staffCtx.request, "auth/login", {
    email: "bep@mealprep.vn",
    password: "Mealprep123!",
  });
  const kState = await apiOk(staffCtx.request, "kitchen/state");
  const leg2 = kState.orders.find((o: { id: string }) => o.id === order2.id)
    .deliveries[0];
  await apiOk(staffCtx.request, "kitchen/delivery-status", {
    deliveryId: leg2.id,
    version: leg2.version,
    status: "PREPARING",
    confirmed: true,
    requestId: crypto.randomUUID(),
  });
  await staffCtx.close();

  await page.goto(`/orders/${order2.id}`);
  await expect(page.getByText("Khóa thao tác hủy:")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Hủy đơn trước giờ chốt" }),
  ).toHaveCount(0);

  // 4. Bảo mật: Đổi mật khẩu + Coming Soon MVP + Quên mật khẩu & khôi phục qua email/SĐT
  await page.goto("/account");
  await page.getByRole("tab", { name: /Bảo mật/ }).click();
  await expect(page.getByText("Coming Soon").first()).toBeVisible();
  await page.getByLabel("Mật khẩu hiện tại").fill("Mealprep123!");
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill("NewPass12345!");
  await page.getByLabel("Nhập lại mật khẩu mới").fill("NewPass12345!");
  await page.getByRole("button", { name: "Cập nhật mật khẩu" }).click();
  await expect(page.getByText("Đã đổi mật khẩu thành công.")).toBeVisible();

  // Kiểm tra responsive 390px không tràn ngang trên /account
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "qa/delivery-flow/05-my-account-390.png",
    fullPage: true,
  });

  // Đăng xuất → Khôi phục mật khẩu qua SĐT
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.waitForURL("http://127.0.0.1:3000/");
  await page.goto("/auth?next=%2Faccount");
  await page
    .getByRole("button", {
      name: "Quên mật khẩu? Khôi phục bằng email hoặc SĐT",
    })
    .click();
  await page.getByLabel("Email hoặc số điện thoại").fill(phone);
  await page.getByRole("button", { name: "Gửi mã khôi phục" }).click();
  const hint = await page
    .getByText(/mã xác nhận của .*:/i)
    .innerText();
  const code = hint.match(/\b(\d{6})\b/)?.[1] ?? "";
  expect(code).toMatch(/^\d{6}$/);
  await page.getByLabel("Mã xác nhận 6 số").fill(code);
  await page.getByLabel("Mật khẩu mới").fill("RecoveredPass123!");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();

  // Đăng nhập lại bằng mật khẩu đã khôi phục
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill("RecoveredPass123!");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL(/\/account$/);
  await expect(page.getByText("Tài khoản của Minh Tài Khoản.")).toBeVisible();
});
