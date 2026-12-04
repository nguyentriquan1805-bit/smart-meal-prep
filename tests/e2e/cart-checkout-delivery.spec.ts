import { expect, test, type APIRequestContext } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { addDays, dateLabel, today } from "../../src/lib/domain";

async function apiPost(
  r: APIRequestContext,
  path: string,
  data: object = {},
) {
  return r.post("/api/" + path, { data });
}

async function apiOk(
  r: APIRequestContext,
  path: string,
  data: object = {},
) {
  const res = await apiPost(r, path, data);
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}

function parseVnd(text: string): number {
  return Number(text.replace(/[^\d]/g, "")) || 0;
}

test.describe("Hoàn thiện giỏ hàng, địa chỉ GrabFood, lịch giao nhiều ngày & bếp", () => {
  test("Luồng E2E hoàn chỉnh: món lẻ + gói tuần → login giữa chừng → địa chỉ ngoài vùng & sổ địa chỉ → lịch tuần → gộp/tách lượt → xác nhận → đổi lịch → bếp theo lượt", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180000);
    await mkdir("qa/delivery-flow", { recursive: true });
    const email = `e2e.delivery.${Date.now()}@mealprep.vn`;

    // 1. Chọn món lẻ trên /meal-kits: mọi món mở bán (kể cả ngày đã qua trong tuần) đều còn chọn được
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/meal-kits");
    await expect(page.getByText("Đã qua ngày phục vụ")).toHaveCount(0);
    const chooseBtn = page.getByRole("button", { name: "Chọn món", exact: true }).first();
    await expect(chooseBtn).toBeVisible();
    await chooseBtn.click();
    await expect(page).toHaveURL(/\/meal-kits$/);
    await expect(page.getByText("1 phần").first()).toBeVisible();
    const incBtn = page.getByRole("button", { name: /^Tăng số lượng / }).first();
    await incBtn.click();
    await expect(page.getByText("2 phần").first()).toBeVisible();

    // 2. Chọn gói ăn theo tuần: toàn bộ 7 ngày (kể cả Thứ 2 đã qua) đều mở chọn trong demo, chốt 3 ngày cuối tuần (T6, T7, CN) & 2 người
    await page.goto("/weekly-packs");
    const packCards = page.locator(".wp-card");
    await expect(packCards.first()).toBeVisible();
    await packCards.first().click();

    await expect(page.getByRole("checkbox", { name: "Thứ 2", exact: true })).toBeEnabled();
    // Chỉ tích đúng 3 ngày liên tiếp kể từ ngày mai (+1, +2, +3) để khớp lịch kiểm tra bên dưới bất kể hôm nay thứ mấy
    const targetDays = [addDays(today(), 1), addDays(today(), 2), addDays(today(), 3)];
    const weekdayNameFor = (iso: string) => {
      const wd = new Date(`${iso}T12:00:00Z`).getUTCDay();
      return ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"][wd];
    };
    const targetNames = new Set(targetDays.map(weekdayNameFor));
    for (const dayName of ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]) {
      const cb = page.getByRole("checkbox", { name: dayName, exact: true });
      const want = targetNames.has(dayName);
      if (want) {
        await expect(cb).toBeEnabled();
        if (!(await cb.isChecked())) await cb.check();
      } else if ((await cb.isEnabled()) && (await cb.isChecked())) {
        await cb.uncheck();
      }
    }
    await page.getByRole("radio", { name: "2 người", exact: true }).check();
    await page.getByRole("button", { name: "Thêm vào giỏ", exact: true }).click();
    await expect(page.getByText(/Đã thêm gói .* vào giỏ hàng/)).toBeVisible();

    // 3. Mở giỏ hàng chung (/cart): chứa cả Gói tuần và Món lẻ, F5 giữ nguyên, chỉnh inline
    await page.getByRole("link", { name: /Xem giỏ hàng/ }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByRole("heading", { name: "Gói ăn theo tuần" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Món lẻ từ thực đơn" })).toBeVisible();

    // Kiểm tra F5 giữ nguyên giỏ
    await page.reload();
    await expect(page.getByRole("heading", { name: "Gói ăn theo tuần" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Món lẻ từ thực đơn" })).toBeVisible();

    // Chỉnh số người gói tuần ngay trong giỏ từ 2 người → 1 người
    await page
      .getByRole("group", { name: "Số người" })
      .getByRole("button", { name: "1 người", exact: true })
      .click();
    await expect(page.getByText("3 ngày (6 bữa trưa & tối) · 1 người")).toBeVisible();
    await expect(page.getByText("Phí vận chuyển", { exact: true }).locator("..")).toContainText("Chưa tính");
    await expect(page.getByText(/đợt dự kiến: 30\.000/)).toHaveCount(0);

    // Kiểm tra responsive /cart ở 1440px và 390px
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({ path: "qa/delivery-flow/01-cart-1440.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({ path: "qa/delivery-flow/01-cart-390.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 4. Tiếp tục thanh toán → chuyển tới /checkout/[id] (chưa login) → đăng nhập quay lại đúng nháp
    await page.getByRole("button", { name: "Tiếp tục thanh toán", exact: true }).click();
    await page.waitForURL(/\/checkout\/.+/);
    const checkoutUrl = page.url();
    const draftId = checkoutUrl.split("/checkout/")[1];
    await expect(page.getByRole("heading", { name: "Giao đến" })).toBeVisible();
    await page.getByRole("link", { name: "Đăng nhập để tiếp tục đặt" }).click();
    await page.waitForURL(/\/auth\?next=/);

    await page.getByRole("tab", { name: "Tạo tài khoản" }).click();
    await page.getByLabel("Họ tên").fill("Khách E2E");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Mật khẩu").fill("Mealprep123!");
    await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
    await page.waitForURL(checkoutUrl);
    await expect(page.getByRole("button", { name: "Thêm địa chỉ", exact: true })).toBeVisible();
    await expect(page.locator("aside.summary")).toContainText("Chưa tính (chọn địa chỉ giao)");

    // 5. Địa chỉ nhận hàng: chặn ngoài vùng tại trường địa chỉ, thêm "Nhà" (Quận 1) + lưu sổ
    await page.getByRole("button", { name: "Thêm địa chỉ", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Họ tên người nhận").fill("Khách E2E");
    await dialog.getByLabel("Số điện thoại").fill("0909123456");
    await dialog.getByLabel("Khu vực tại TP.HCM").selectOption("TP. Thủ Đức");
    await dialog.getByLabel("Số nhà và tên đường").fill("10 Võ Văn Ngân");
    await dialog.getByRole("button", { name: "Xác nhận địa chỉ" }).click();
    await expect(dialog.getByText(/hiện ngoài vùng giao hàng của À POINT/i)).toBeVisible();

    // Chọn vùng hợp lệ Quận 1 và lưu
    await dialog.getByLabel("Khu vực tại TP.HCM").selectOption("Quận 1");
    await dialog.getByLabel("Số nhà và tên đường").fill("12 Lê Lợi");
    await dialog.getByLabel("Tầng (tùy chọn)").fill("Tầng 3");
    await dialog.getByRole("button", { name: "Xác nhận địa chỉ" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(".ap-selected-address-box")).toContainText("12 Lê Lợi");
    await expect(page.locator(".ap-selected-address-box")).toContainText("Quận 1");

    // 6. Ca mẫu lịch nhận hàng: Thứ 6, Thứ 7, Chủ nhật (3 ngày)
    const fri = addDays(today(), 1);
    const sat = addDays(today(), 2);
    const sun = addDays(today(), 3);
    const dayCards = page.locator(".ap-schedule-day");
    // Có thể có hôm nay (nếu món lẻ trên thực đơn thuộc hôm nay) hoặc chỉ 3 ngày cuối tuần
    const friCard = dayCards.filter({ hasText: dateLabel(fri) });
    const satCard = dayCards.filter({ hasText: dateLabel(sat) });
    const sunCard = dayCards.filter({ hasText: dateLabel(sun) });
    await expect(friCard).toBeVisible();
    await expect(satCard).toBeVisible();
    await expect(sunCard).toBeVisible();

    // 6a. Trên ngày đầu tiên (Thứ 6), đặt bữa trưa = 11:00–12:00 và áp dụng cho các bữa trưa tiếp theo
    await friCard.locator(".ap-delivery-leg").first().getByRole("button", { name: "Đổi giờ", exact: true }).click();
    const slotDialog = page.getByRole("dialog");
    await slotDialog.getByRole("radio", { name: /11:00–12:00/ }).check();
    await slotDialog.getByLabel("Áp dụng giờ này cho các bữa trưa tiếp theo").check();
    await slotDialog.getByRole("button", { name: "Xác nhận khung giờ", exact: true }).click();
    await expect(slotDialog).toBeHidden();

    // 6b. Trên Thứ 7, đổi riêng bữa trưa sang 10:00–11:00 và đổi địa chỉ riêng sang Công ty (Quận 3)
    const satLunchLeg = satCard.locator(".ap-delivery-leg").first();
    await satLunchLeg.getByRole("button", { name: "Đổi giờ", exact: true }).click();
    await page.getByRole("dialog").getByRole("radio", { name: /10:00–11:00/ }).check();
    await page.getByRole("dialog").getByRole("button", { name: "Xác nhận khung giờ", exact: true }).click();
    await expect(satLunchLeg).toContainText("10:00–11:00");

    await satLunchLeg.getByRole("button", { name: "Đổi địa chỉ lượt này" }).click();
    const addrDialog2 = page.getByRole("dialog");
    await addrDialog2.getByRole("tab", { name: "+ Nhập địa chỉ mới" }).click();
    await addrDialog2.getByRole("button", { name: "Công ty", exact: true }).click();
    await addrDialog2.getByLabel("Họ tên người nhận").fill("Khách Công Ty");
    await addrDialog2.getByLabel("Số điện thoại").fill("0908765432");
    await addrDialog2.getByLabel("Khu vực tại TP.HCM").selectOption("Quận 3");
    await addrDialog2.getByLabel("Số nhà và tên đường").fill("88 Võ Văn Tần");
    await addrDialog2.getByRole("button", { name: "Xác nhận địa chỉ" }).click();
    await expect(satLunchLeg).toContainText("88 Võ Văn Tần");
    await expect(satLunchLeg).toContainText("Công ty");

    // Xác minh Thứ 6 và Chủ nhật vẫn giữ 11:00–12:00 và Nhà (12 Lê Lợi)
    await expect(friCard.locator(".ap-delivery-leg").first()).toContainText("11:00–12:00");
    await expect(friCard.locator(".ap-delivery-leg").first()).toContainText("12 Lê Lợi");
    await expect(sunCard.locator(".ap-delivery-leg").first()).toContainText("11:00–12:00");
    await expect(sunCard.locator(".ap-delivery-leg").first()).toContainText("12 Lê Lợi");

    // 7. Kiểm tra gộp tối cùng trưa (giảm 15.000đ) và prompt chọn địa chỉ chung khi khác địa chỉ + tách lại
    const shippingLocator = page.locator("aside.summary dt:has-text('Phí giao') + dd");
    const feeBefore = parseVnd(await shippingLocator.innerText());

    // Chủ nhật: cùng địa chỉ Nhà → gộp ngay giảm 15.000đ
    await sunCard.getByRole("button", { name: "Nhận chung bữa trưa" }).click();
    await expect(sunCard.getByText(/Hai bữa trưa và tối được giao chung/)).toBeVisible();
    const feeAfterSameAddrMerge = parseVnd(await shippingLocator.innerText());
    expect(feeAfterSameAddrMerge).toBe(feeBefore - 15000);

    // Thứ 7: trưa là Công ty, tối là Nhà → hỏi chọn địa chỉ chung trước khi gộp
    await satCard.getByRole("button", { name: "Nhận chung bữa trưa" }).click();
    const sharedDlg = page.getByRole("dialog");
    await expect(sharedDlg).toContainText("Chọn địa chỉ chung");
    await sharedDlg.getByRole("radio", { name: /Công ty/ }).check();
    await sharedDlg.getByRole("button", { name: "Gộp nhận chung (15.000 ₫)" }).click();
    await expect(sharedDlg).toBeHidden();
    await expect(satCard.getByText(/Hai bữa trưa và tối được giao chung/)).toBeVisible();
    const feeAfterDiffAddrMerge = parseVnd(await shippingLocator.innerText());
    expect(feeAfterDiffAddrMerge).toBe(feeAfterSameAddrMerge - 15000);

    // Tách Thứ 7 lại thành 2 lượt riêng → phí tăng lại 15.000đ
    await satCard.getByRole("button", { name: "Tách nhận riêng ca tối" }).click();
    await expect(satCard.getByRole("button", { name: "Nhận chung bữa trưa" })).toBeVisible();
    const feeAfterSplit = parseVnd(await shippingLocator.innerText());
    expect(feeAfterSplit).toBe(feeAfterSameAddrMerge);

    // F5 trên /checkout giữ nguyên toàn bộ lựa chọn lịch & địa chỉ
    await page.reload();
    await expect(satCard.locator(".ap-delivery-leg").first()).toContainText("10:00–11:00");
    await expect(satCard.locator(".ap-delivery-leg").first()).toContainText("88 Võ Văn Tần");
    expect(parseVnd(await shippingLocator.innerText())).toBe(feeAfterSameAddrMerge);

    // Kiểm tra UI & viewport 390px + 1440px trên /checkout
    await page.screenshot({ path: "qa/delivery-flow/02-checkout-1440.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await expect(page.locator(".ap-mobile-checkout-bar")).toBeVisible();
    await page.screenshot({ path: "qa/delivery-flow/02-checkout-390.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 8. Đặt hàng → màn hình Đặt hàng thành công → Theo dõi đơn hàng (/orders/[id])
    await page.getByRole("button", { name: "Đặt hàng", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Đặt hàng thành công" }),
    ).toBeVisible({ timeout: 25000 });
    await page.getByRole("link", { name: "Theo dõi đơn hàng" }).click();
    await page.waitForURL(/\/orders\/.+/);
    const orderId = page.url().split("/orders/")[1].split("?")[0];
    await expect(page.getByText(/Đã xác nhận đơn mô phỏng/)).toBeVisible();

    // Mở lại /cart → giỏ hàng đã được dọn các mục đã đặt
    await page.goto("/cart");
    await expect(page.getByText("Bạn chưa chọn món hoặc gói ăn nào.")).toBeVisible();

    // Kiểm tra chống tạo hai đơn khi bấm/gọi confirm lại cùng draftId
    const secondConfirm = await apiOk(page.request, `drafts/${draftId}/confirm`, {});
    expect(secondConfirm.id).toBe(orderId);

    // 9. Trên /orders/[id]: đổi giờ một lượt chưa quá hạn, xem trước chênh lệch, xác nhận lưu
    await page.goto(`/orders/${orderId}`);
    await page.screenshot({ path: "qa/delivery-flow/03-order-1440.png", fullPage: true });
    const friOrderLeg = page.locator(".order-delivery").filter({ hasText: dateLabel(fri) }).first();
    await friOrderLeg.getByRole("button", { name: "Đổi giờ / địa chỉ" }).click();
    const reschedDlg = page.getByRole("dialog");
    await reschedDlg.getByRole("radio", { name: /10:00–11:00/ }).check();
    await reschedDlg.getByRole("button", { name: "Xem trước lịch mới & phí chênh lệch" }).click();
    await expect(reschedDlg.getByText("Đối chiếu trước khi lưu")).toBeVisible();
    await reschedDlg.getByRole("button", { name: "Xác nhận lưu lịch mới" }).click();
    await expect(reschedDlg).toBeHidden();
    await expect(friOrderLeg).toContainText("10:00–11:00");

    // 10. Kiểm tra màn hình bếp (/kitchen và /kitchen/orders): xem đúng lịch giao mới và cập nhật riêng 1 lượt
    const staffCtx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    await apiOk(staffCtx.request, "auth/login", {
      email: "bep@mealprep.vn",
      password: "Mealprep123!",
    });
    const staffPage = await staffCtx.newPage();
    await staffPage.setViewportSize({ width: 1440, height: 900 });

    // Trên /kitchen tổng quan: chọn Thứ 7 (sat) để xem bảng "Công việc theo ca" có đúng lượt 10:00–11:00 @ 88 Võ Văn Tần
    await staffPage.goto("/kitchen");
    await staffPage.getByLabel("Ngày khả dụng / giao").selectOption(sat);
    const overviewRow = staffPage.locator("tr").filter({ hasText: orderId });
    await expect(overviewRow.first()).toBeVisible();
    await expect(overviewRow.filter({ hasText: "10:00–11:00" }).first()).toBeVisible();
    await expect(overviewRow.filter({ hasText: "88 Võ Văn Tần" }).first()).toBeVisible();

    // Trên /kitchen/orders: chọn ngày Thứ 7 (sat), thấy đúng lượt 10:00–11:00 @ 88 Võ Văn Tần (Công ty)
    await staffPage.goto("/kitchen/orders");
    await staffPage.getByLabel("Ngày khả dụng / giao").selectOption(sat);
    const satArticle = staffPage
      .locator("article")
      .filter({ hasText: orderId })
      .filter({ hasText: "10:00–11:00" })
      .filter({ hasText: "88 Võ Văn Tần" });
    await expect(satArticle).toBeVisible();
    await expect(satArticle).toContainText("10:00–11:00");
    await staffPage.screenshot({ path: "qa/delivery-flow/04-kitchen-orders-1440.png", fullPage: true });

    // Bắt đầu sơ chế lượt Thứ 7 ngay trên UI, xác minh các ngày khác giữ nguyên CONFIRMED
    await satArticle.getByRole("checkbox").first().check();
    await satArticle.getByRole("button", { name: "Xác nhận xuất để sơ chế" }).click();
    await expect(satArticle).toContainText("Đang chuẩn bị");

    const kStateAfter = await apiOk(staffCtx.request, "kitchen/state");
    const updatedOrder = kStateAfter.orders.find((o: { id: string }) => o.id === orderId);
    expect(updatedOrder.deliveries.length).toBeGreaterThanOrEqual(2);
    const satLeg = updatedOrder.deliveries.find(
      (d: { day: string; delivery_window: string }) =>
        d.day === sat && d.delivery_window === "10:00-11:00",
    );
    const friLeg = updatedOrder.deliveries.find(
      (d: { day: string }) => d.day === fri,
    );
    expect(satLeg.status).toBe("PREPARING");
    expect(friLeg.status).toBe("CONFIRMED");
    expect(updatedOrder.status).not.toBe("DELIVERED");

    await staffCtx.close();

    // 11. Kiểm tra mobile overflow trang /orders/[id]
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({ path: "qa/delivery-flow/03-order-390.png", fullPage: true });
  });

  test("Slot hết chỗ, hết hạn và tranh lượt cuối cùng giữa hai khách chỉ cho phép một đơn", async ({
    browser,
    request,
  }) => {
    const testDay = addDays(today(), 2);
    // Đăng nhập bếp để cấu hình capacity = 1 cho khung giờ 10:00-11:00 ngày testDay
    const staffCtx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    await apiOk(staffCtx.request, "auth/login", {
      email: "bep@mealprep.vn",
      password: "Mealprep123!",
    });

    // Lấy snapshot slotStates hiện tại trước khi khóa sức chứa còn đúng 1 chỗ
    const slotsBefore = await apiOk(staffCtx.request, "kitchen/state");
    const slotRow = (slotsBefore.slotStates ?? []).find(
      (s: { day: string; deliveryWindow: string }) =>
        s.day === testDay && s.deliveryWindow === "10:00-11:00",
    );
    const bookedNow = Number(slotRow?.booked ?? 0);

    await apiOk(staffCtx.request, "kitchen/delivery-slots", {
      day: testDay,
      deliveryWindow: "10:00-11:00",
      capacity: bookedNow + 1,
      disabled: false,
    });

    try {
      // Tạo hai khách hàng cạnh tranh đúng khung 10:00-11:00 ngày testDay (chỉ còn đúng 1 chỗ)
      const ctxA = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
      const ctxB = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
      const ts = Date.now();
      await apiOk(ctxA.request, "auth/register", {
        email: `race.a.${ts}@mealprep.vn`,
        password: "Mealprep123!",
        name: "Khách A",
      });
      await apiOk(ctxB.request, "auth/register", {
        email: `race.b.${ts}@mealprep.vn`,
        password: "Mealprep123!",
        name: "Khách B",
      });

      const kitId = `menu-${testDay}-LUNCH`;
      const draftA = await apiOk(ctxA.request, "drafts/standard", {
        kitId,
        servings: 1,
        startDay: testDay,
      });
      const draftB = await apiOk(ctxB.request, "drafts/standard", {
        kitId,
        servings: 1,
        startDay: testDay,
      });

      await apiOk(ctxA.request, `drafts/${draftA.id}/deliveries`, {
        day: testDay,
        deliveryWindow: "10:00-11:00",
      });
      await apiOk(ctxB.request, `drafts/${draftB.id}/deliveries`, {
        day: testDay,
        deliveryWindow: "10:00-11:00",
      });

      const addrPayload = {
        label: "Nhà",
        name: "Khách Race",
        phone: "0909123456",
        district: "Quận 1",
        street: "55 Nguyễn Huệ",
      };
      const [resA, resB] = await Promise.all([
        apiPost(ctxA.request, `drafts/${draftA.id}/confirm`, {
          defaultAddress: addrPayload,
        }),
        apiPost(ctxB.request, `drafts/${draftB.id}/confirm`, {
          defaultAddress: addrPayload,
        }),
      ]);
      expect([resA.status(), resB.status()].sort()).toEqual([200, 409]);

      await ctxA.close();
      await ctxB.close();
    } finally {
      // Khôi phục capacity mặc định 40 để không ảnh hưởng demo
      await apiOk(staffCtx.request, "kitchen/delivery-slots", {
        day: testDay,
        deliveryWindow: "10:00-11:00",
        capacity: 40,
        disabled: false,
      });
      await staffCtx.close();
    }
    void request;
  });

  test("Thực đơn cá nhân hóa bỏ điều kiện thực nhập, chọn từng bữa đưa đúng bữa vào thanh toán và giữ phần cá nhân hóa", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    const ts = Date.now();
    await apiOk(ctx.request, "auth/register", {
      email: `planner.demo.${ts}@mealprep.vn`,
      password: "Mealprep123!",
      name: "Khách Planner",
    });

    const fri = addDays(today(), 1);
    const sat = addDays(today(), 2);
    const plan = await apiOk(ctx.request, "ai/plans", {
      age: 29,
      sex: "male",
      height: 172,
      weight: 66,
      activity: 1.375,
      goal: "healthy",
      servings: 2,
      likes: [],
      dislikes: [],
      avoid: [],
      minutes: 45,
      budget: 900000,
      save: false,
      slots: [
        { day: fri, meal: "LUNCH" },
        { day: sat, meal: "DINNER" },
      ],
      requestId: crypto.randomUUID(),
    });

    expect(plan.data.meals).toHaveLength(2);
    // Tất cả bữa mở bán đều đặt được kể cả khi kho chưa có thực nhập
    const draft = await apiOk(ctx.request, `plans/${plan.id}/checkout`, {
      mealIds: [plan.data.meals[0].id],
      revision: plan.revision,
    });
    expect(draft.data.meals).toHaveLength(1);
    expect(draft.data.meals[0].servings).toBe(2);
    expect(draft.data.meals[0].originKind).toBe("PLAN");

    const order = await apiOk(ctx.request, `drafts/${draft.id}/confirm`, {
      defaultAddress: {
        label: "Nhà",
        name: "Khách Planner",
        phone: "0909555666",
        district: "Bình Thạnh",
        street: "99 Điện Biên Phủ",
        saveToBook: true,
      },
    });
    expect(order.id).toBeTruthy();

    const p = await ctx.newPage();
    await p.goto(`/orders/${order.id}`);
    await expect(p.getByText(/Đã xác nhận đơn mô phỏng/)).toBeVisible();
    await expect(p.getByText("99 Điện Biên Phủ").first()).toBeVisible();
    await ctx.close();
  });

  test("Giỏ hàng nâng cao: khẩu phần 1/2 người tách số lượng, sửa ngày/buổi + cảnh báo trùng buổi, đổi món trực tiếp, gói 3/5 bữa, mã giảm giá & đợt giao hạn chốt", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/meal-kits");
    const chooseBtns = page.getByRole("button", { name: "Chọn món", exact: true });
    await expect(chooseBtns.first()).toBeVisible();
    await chooseBtns.nth(0).click();
    if ((await chooseBtns.count()) > 0) {
      await chooseBtns.first().click();
    }

    await page.goto("/cart");
    await expect(page.getByRole("heading", { name: "Giỏ hàng của bạn" })).toBeVisible();
    await expect(page.getByText(/kcal\/phần · \d+ phút nấu/).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Lịch giao hàng" })).toBeVisible();
    await expect(page.getByText(/Kho thực nhập thiếu/)).toHaveCount(0);
    await expect(page.getByText(/lượt bếp/)).toHaveCount(0);
    await expect(page.getByText(/hạn dùng 24h/)).toHaveCount(0);
    await expect(page.getByText(/Giờ chốt đơn/)).toHaveCount(0);

    // Tách Khẩu phần (2 người) khỏi Số lượng kit (+ -> 2 kit) -> đạt mốc 3+ bữa & gói ưu đãi
    const firstDishCard = page.locator("li").filter({ hasText: "Món lẻ thực đơn" }).first();
    await firstDishCard.getByRole("button", { name: "2 người", exact: true }).click();
    await firstDishCard.getByRole("button", { name: /^Tăng số lượng kit / }).click();
    await expect(firstDishCard.getByText("2 kit")).toBeVisible();

    // Tăng lên >= 3 bữa để kiểm tra Bundle Tracker tự áp dụng ưu đãi gói 3 bữa
    await expect(page.getByText(/Đã chọn \d+\/[35] bữa/)).toBeVisible();

    // Chỉnh 2 món về cùng ngày & giờ để kích hoạt cảnh báo nhẹ trùng buổi, sau đó tách lại
    const secondDishCard = page.locator("li").filter({ hasText: "Món lẻ thực đơn" }).nth(1);
    if (await secondDishCard.isVisible()) {
      const tomorrow = addDays(today(), 1);
      await firstDishCard.getByLabel("Ngày muốn giao").selectOption(tomorrow);
      await firstDishCard.getByLabel("Thời gian giao").selectOption("17:00-18:00");
      await secondDishCard.getByLabel("Ngày muốn giao").selectOption(tomorrow);
      await secondDishCard.getByLabel("Thời gian giao").selectOption("17:00-18:00");
      await expect(page.getByText("Lưu ý trùng buổi nấu:")).toBeVisible();

      // Đổi món thứ 2 sang khung trưa để hết trùng
      await secondDishCard.getByLabel("Thời gian giao").selectOption("11:00-12:00");
      await expect(page.getByText("Lưu ý trùng buổi nấu:")).toHaveCount(0);
    }

    // Đổi món trực tiếp trong giỏ
    await firstDishCard.getByRole("button", { name: "Đổi món", exact: true }).click();
    const swapDlg = page.getByRole("dialog");
    await expect(swapDlg).toBeVisible();
    await swapDlg.getByRole("button", { name: "Chọn món này" }).first().click();
    await expect(swapDlg).toBeHidden();

    // Áp dụng mã ưu đãi APOINT10
    await page.getByLabel("Mã ưu đãi / Voucher").fill("APOINT10");
    await page.getByRole("button", { name: "Áp dụng", exact: true }).click();
    await expect(page.getByText(/Đã áp dụng APOINT10/)).toBeVisible();

    await page.screenshot({ path: "qa/delivery-flow/06-cart-enhanced-1440.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({ path: "qa/delivery-flow/06-cart-enhanced-390.png", fullPage: true });

    // Tiếp tục thanh toán sang /checkout/[id] -> thấy đúng giảm giá ưu đãi đã tính
    await page.getByRole("button", { name: "Tiếp tục thanh toán", exact: true }).click();
    await page.waitForURL(/\/checkout\/.+/);
    await expect(page.locator("aside.summary")).toContainText("APOINT10");
  });

  test("Checkout kiểu Grab: tốc độ giao, chỉnh số lượng, voucher, đủ 5 phương thức thanh toán và giả lập Thành công/Thất bại/Timeout", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    const ts = Date.now();
    await apiOk(ctx.request, "auth/register", {
      email: `grab.pay.${ts}@mealprep.vn`,
      password: "Mealprep123!",
      name: "Khách GrabPay",
    });

    const page = await ctx.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/meal-kits");
    const chooseBtns = page.getByRole("button", { name: "Chọn món", exact: true });
    await expect(chooseBtns.first()).toBeVisible();
    await chooseBtns.first().click();

    await page.goto("/cart");
    await page.getByRole("button", { name: "Tiếp tục thanh toán", exact: true }).click();
    await page.waitForURL(/\/checkout\/.+/);

    // Thêm địa chỉ hợp lệ Quận 1
    await page.getByRole("button", { name: "Thêm địa chỉ", exact: true }).click();
    const addrDlg = page.getByRole("dialog");
    await addrDlg.getByLabel("Họ tên người nhận").fill("Khách GrabPay");
    await addrDlg.getByLabel("Số điện thoại").fill("0909123456");
    await addrDlg.getByLabel("Khu vực tại TP.HCM").selectOption("Quận 1");
    await addrDlg.getByLabel("Số nhà và tên đường").fill("18 Hai Bà Trưng");
    await addrDlg.getByRole("button", { name: "Xác nhận địa chỉ" }).click();
    await expect(addrDlg).toBeHidden();

    // Đổi tốc độ giao Ưu tiên (25k) & Tiết kiệm (10k)
    await page.getByRole("radio", { name: /Ưu tiên/ }).click();
    await expect(page.locator("aside.summary dt:has-text('Phí giao') + dd")).toContainText("25.000");
    await page.getByRole("radio", { name: /Tiết kiệm/ }).click();
    await expect(page.locator("aside.summary dt:has-text('Phí giao') + dd")).toContainText("10.000");

    // Tăng số lượng món (+) & mở Voucher GIAM20K
    await page.getByRole("button", { name: /^Tăng số lượng / }).first().click();
    await page.getByRole("button", { name: /Mã giảm giá \/ Voucher/ }).click();
    const voucherDlg = page.getByRole("dialog");
    await voucherDlg.getByRole("button", { name: /GIAM20K/ }).click();
    await expect(voucherDlg).toBeHidden();
    await expect(page.locator("aside.summary")).toContainText("GIAM20K");

    // Mở Phương thức thanh toán -> kiểm tra nhóm Thẻ mới báo lỗi khi thiếu -> chọn MoMo -> rồi chọn VietQR
    await page.getByRole("button", { name: "Thay đổi", exact: true }).nth(1).click();
    const payDlg = page.getByRole("dialog");
    await payDlg.getByText("Thẻ quốc tế (Visa, Mastercard, JCB)").click();
    await payDlg.getByRole("button", { name: "+ Thêm thẻ mới" }).click();
    await payDlg.getByRole("button", { name: "Xác nhận phương thức" }).click();
    await expect(payDlg.getByText("Số thẻ gồm 15–16 chữ số.")).toBeVisible();

    // Đổi sang MoMo -> kiểm tra nhãn CTA đổi thành "Thanh toán qua MoMo"
    await payDlg.getByText("Ví điện tử").click();
    await payDlg.getByRole("button", { name: /MoMo/ }).click();
    await payDlg.getByRole("button", { name: "Xác nhận phương thức" }).click();
    await expect(payDlg).toBeHidden();
    await expect(page.getByRole("button", { name: "Thanh toán qua MoMo", exact: true })).toBeVisible();

    // Đổi sang VietQR -> kiểm tra CTA "Tạo mã VietQR" -> mở QR modal -> test chế độ Hết thời gian & Tạo lại mã QR
    await page.getByRole("button", { name: "Thay đổi", exact: true }).nth(1).click();
    const payDlg2 = page.getByRole("dialog");
    await payDlg2.getByText("Chuyển khoản nhanh VietQR (Napas 247)").click();
    await payDlg2.getByRole("button", { name: "Xác nhận phương thức" }).click();
    await expect(page.getByRole("button", { name: "Tạo mã VietQR", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Tạo mã VietQR", exact: true }).click();
    const qrDlg = page.getByRole("dialog");
    await expect(qrDlg.getByLabel("Mã VietQR thanh toán đơn hàng")).toBeVisible();
    await qrDlg.getByRole("button", { name: "Hết thời gian" }).click();
    await qrDlg.getByRole("button", { name: "Tôi đã chuyển khoản" }).click();
    await expect(page.getByRole("heading", { name: "Hết thời gian thanh toán" })).toBeVisible({ timeout: 5000 });
    await page.getByRole("button", { name: "Tạo lại mã QR" }).click();

    // Xác nhận thành công từ modal VietQR
    const qrDlg2 = page.getByRole("dialog");
    await qrDlg2.getByRole("button", { name: "Tôi đã chuyển khoản" }).click();
    await expect(page.getByRole("heading", { name: "Đặt hàng thành công" })).toBeVisible({ timeout: 25000 });
    await expect(page.getByRole("link", { name: "Theo dõi đơn hàng" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Về trang chủ" })).toBeVisible();

    await ctx.close();
  });

  test("Product Verification toàn trình: Khách chọn món → giỏ hàng → thanh toán → Bếp sơ chế, kiểm tra kit, đóng gói, bàn giao → Khách nhận hàng & mở mã QR", async ({
    browser,
  }) => {
    test.setTimeout(180000);
    const ts = Date.now();
    const customerCtx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    await apiOk(customerCtx.request, "auth/register", {
      email: `pv.full.${ts}@mealprep.vn`,
      password: "Mealprep123!",
      name: "Khách PV Full",
    });

    const page = await customerCtx.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Khách chọn món lẻ từ thực đơn & vào giỏ hàng chọn ngày + khung giờ muốn giao
    await page.goto("/meal-kits");
    const chooseBtn = page.getByRole("button", { name: "Chọn món", exact: true }).first();
    await expect(chooseBtn).toBeVisible();
    await chooseBtn.click();

    await page.goto("/cart");
    const tomorrow = addDays(today(), 1);
    const dishCard = page.locator("li").filter({ hasText: "Món lẻ thực đơn" }).first();
    await dishCard.getByLabel("Ngày muốn giao").selectOption(tomorrow);
    await dishCard.getByLabel("Thời gian giao").selectOption("17:00-18:00");
    await page.getByRole("button", { name: "Tiếp tục thanh toán", exact: true }).click();
    await page.waitForURL(/\/checkout\/.+/);

    // 2. Trên /checkout/[id]: thêm địa chỉ, nhập ghi chú tài xế, chọn tốc độ Tiêu chuẩn, thanh toán VietQR -> Đặt hàng thành công
    await page.getByRole("button", { name: "Thêm địa chỉ", exact: true }).click();
    const addrDlg = page.getByRole("dialog");
    await addrDlg.getByLabel("Họ tên người nhận").fill("Khách PV Full");
    await addrDlg.getByLabel("Số điện thoại").fill("0909888777");
    await addrDlg.getByLabel("Khu vực tại TP.HCM").selectOption("Quận 1");
    await addrDlg.getByLabel("Số nhà và tên đường").fill("68 Nguyễn Huệ");
    await addrDlg.getByRole("button", { name: "Xác nhận địa chỉ" }).click();
    await expect(addrDlg).toBeHidden();

    await page.getByLabel("Ghi chú cho tài xế").fill("Gọi trước khi giao 5 phút");
    await page.screenshot({ path: "qa/delivery-flow/pv-01-checkout.png", fullPage: true });

    await page.getByRole("button", { name: "Đặt hàng", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đặt hàng thành công" })).toBeVisible({ timeout: 25000 });
    await page.screenshot({ path: "qa/delivery-flow/pv-02-success.png", fullPage: true });

    await page.getByRole("link", { name: "Theo dõi đơn hàng" }).click();
    await page.waitForURL(/\/orders\/.+/);
    const orderId = page.url().split("/orders/")[1].split("?")[0];
    await expect(page.getByText(/Đã xác nhận/).first()).toBeVisible();

    // 3. Bếp đăng nhập xử lý toàn bộ vòng đời đơn hàng: CONFIRMED -> PREPARING -> PACKED -> HANDED_OFF -> DELIVERED
    const staffCtx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    await apiOk(staffCtx.request, "auth/login", {
      email: "bep@mealprep.vn",
      password: "Mealprep123!",
    });
    const staffPage = await staffCtx.newPage();
    await staffPage.setViewportSize({ width: 1440, height: 900 });
    await staffPage.goto("/kitchen/orders");
    await staffPage.getByLabel("Ngày khả dụng / giao").selectOption(tomorrow);

    const ticket = staffPage.locator("article.prep-ticket").filter({ hasText: orderId });
    await expect(ticket).toBeVisible();

    // 3a. Bắt đầu sơ chế (CONFIRMED -> PREPARING)
    await ticket.getByRole("checkbox").first().check();
    await ticket.getByRole("button", { name: "Xác nhận xuất để sơ chế" }).click();
    await expect(ticket).toContainText("Đang chuẩn bị", { timeout: 25000 });

    // 3b. Tick toàn bộ checklist kiểm tra kit để mở khóa Đóng gói (PREPARING -> PACKED)
    const kitCheckboxes = ticket.locator(".prep-checks input[type='checkbox']");
    const checkCount = await kitCheckboxes.count();
    expect(checkCount).toBeGreaterThan(0);
    for (let i = 0; i < checkCount; i++) {
      const cb = kitCheckboxes.nth(i);
      if (!(await cb.isChecked())) {
        await cb.check();
        await expect(cb).toBeChecked({ timeout: 10000 });
      }
    }
    const packBtn = ticket.getByRole("button", { name: "Xác nhận đóng gói", exact: true });
    await expect(packBtn).toBeEnabled({ timeout: 25000 });
    await packBtn.click();
    await expect(ticket).toContainText("Đã đóng gói", { timeout: 25000 });

    // 3c. Bàn giao giao hàng (PACKED -> HANDED_OFF)
    const handoffBtn = ticket.getByRole("button", { name: "Bàn giao lượt này", exact: true });
    await expect(handoffBtn).toBeEnabled({ timeout: 25000 });
    await handoffBtn.click();
    await expect(ticket.locator(".status")).toHaveText("Đã bàn giao", { timeout: 25000 });

    // 3d. Giao thành công (HANDED_OFF -> DELIVERED)
    const deliveredBtn = ticket.getByRole("button", { name: "Đã giao · mô phỏng", exact: true });
    await expect(deliveredBtn).toBeEnabled({ timeout: 25000 });
    await deliveredBtn.click();
    await expect(ticket.locator(".status")).toHaveText("Đã giao", { timeout: 25000 });
    await staffPage.screenshot({ path: "qa/delivery-flow/pv-03-kitchen-delivered.png", fullPage: true });
    await staffCtx.close();

    // 4. Khách hàng tải lại /orders/[id]: xác nhận đơn đã đến tay & mở hướng dẫn QR thành công
    await page.reload();
    await expect(page.getByText(/Đã giao/).first()).toBeVisible();
    await page.screenshot({ path: "qa/delivery-flow/pv-04-customer-delivered.png", fullPage: true });

    const qrLink = page.locator("a[href^='/kit/']").first();
    if ((await qrLink.count()) > 0) {
      await qrLink.click();
      await page.waitForURL(/\/kit\/.+/);
      await expect(page.getByRole("heading").first()).toBeVisible();
    }

    await customerCtx.close();
  });
});
