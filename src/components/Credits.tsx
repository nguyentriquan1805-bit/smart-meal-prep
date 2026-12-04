"use client";
import Link from "next/link";
import { useState } from "react";
import type { Wallet, CreditOverview, CreditCode } from "@/lib/types";
import { currency } from "@/lib/domain";
import { api, errorText, Notice, Field, Drawer } from "./ui";
export function CreditStrip({
  balance,
  onNavigateToCredits,
}: {
  balance?: Wallet;
  onNavigateToCredits?: () => void;
}) {
  return (
    <div className="credit-strip">
      <div>
        <strong>
          {balance?.unlimited
            ? "Tài khoản demo · Không giới hạn lượt"
            : balance && !balance.free_plan_used
              ? "Bạn có 1 lần tạo tuần miễn phí"
              : "Lượt cá nhân hóa"}
        </strong>
        <span>
          {balance?.unlimited
            ? "Không giới hạn lượt tạo tuần · Không giới hạn lượt đổi món"
            : balance
              ? `${balance.plan_credits} lượt tạo tuần · ${balance.swap_credits} lượt đổi món`
              : "Đăng nhập để nhận một thực đơn tuần miễn phí"}
        </span>
      </div>
      {onNavigateToCredits ? (
        <button
          type="button"
          className="text-link"
          onClick={onNavigateToCredits}
        >
          Nạp & xem lượt
        </button>
      ) : (
        <Link className="text-link" href="/credits">
          Nạp & xem lượt
        </Link>
      )}
    </div>
  );
}
export function CodeCard({
  code,
  onRedeem,
}: {
  code: CreditCode;
  onRedeem?: () => Promise<void>;
}) {
  const [used, setUsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <article className="code-card">
      <div>
        <strong>
          {code.source === "MEAL_KIT"
            ? `Quà từ đơn ${code.source_id}`
            : "Mã gói lượt đã mua"}
        </strong>
        <span className="small">
          {code.plan_credits} lượt tạo tuần + {code.swap_credits} lượt đổi món
        </span>
      </div>
      <p className="redemption-code">{code.code_value}</p>
      <div className="button-row">
        <button
          className="secondary"
          type="button"
          disabled={busy || !!code.redeemed_at || used}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const r = await api("credits/redeem", { code: code.code_value });
              setMessage(r.message);
              setUsed(true);
              await onRedeem?.();
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {code.redeemed_at || used
            ? "Đã nạp"
            : busy
              ? "Đang nạp…"
              : "Nạp mã này"}
        </button>
        <button
          className="text-button"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code.code_value);
              setMessage("Đã sao chép mã.");
            } catch {
              setError("Chọn mã phía trên để sao chép thủ công.");
            }
          }}
        >
          Sao chép mã
        </button>
      </div>
      {message && <Notice>{message}</Notice>}
      {error && <Notice error>{error}</Notice>}
    </article>
  );
}
export default function Credits({
  initial,
  returnTo,
}: {
  initial: CreditOverview;
  returnTo?: string;
}) {
  const [state, setState] = useState(initial);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<
    CreditOverview["products"][number] | null
  >(null);
  const [purchaseKey, setPurchaseKey] = useState("");
  async function refresh() {
    setState(await api("credits/state"));
  }
  return (
    <div className="container page">
      <div className="page-intro">
        <h1>Thêm lượt, thêm bữa vừa ý.</h1>
        <p>Tạo một thực đơn cho tuần mới hoặc đổi riêng bữa bạn muốn chỉnh.</p>
      </div>
      <CreditStrip balance={state.balance} />
      {returnTo && (
        <Notice>
          Bạn đang có bản nháp thực đơn đang tạo dở. Sau khi nạp thêm lượt, hãy{" "}
          <Link href={returnTo}>tiếp tục tạo thực đơn</Link>.
        </Notice>
      )}
      <div className="credit-policy">
        <h2>Mỗi lượt được dùng thế nào?</h2>
        <dl>
          <div>
            <dt>Lần đầu miễn phí</dt>
            <dd>1 thực đơn cho tối đa 7 ngày</dd>
          </div>
          <div>
            <dt>1 lượt tạo tuần</dt>
            <dd>Tạo một thực đơn mới theo hồ sơ và lịch đã chọn</dd>
          </div>
          <div>
            <dt>1 lượt đổi món</dt>
            <dd>Đổi đúng một bữa, giữ các bữa còn lại</dd>
          </div>
        </dl>
        <p className="small">
          Điền/sửa hồ sơ và xem lại thực đơn không mất lượt. Chỉ trừ lượt khi
          tạo hoặc lưu đổi món thành công. Lượt không tự làm mới mỗi tuần.
        </p>
      </div>
      <Notice>
        Bản demo: thanh toán mô phỏng, không thu tiền thật. Giá và số lượt là
        cấu hình mẫu. AI chưa cấu hình sẽ hiển thị “Gợi ý theo tiêu chí”.
      </Notice>
      {message && (
        <div>
          <Notice>{message}</Notice>
          {returnTo &&
            (state.balance?.unlimited ||
              (state.balance?.plan_credits || 0) > 0) && (
            <div style={{ marginTop: "12px", marginBottom: "16px" }}>
              <Link className="btn" href={returnTo}>
                Tiếp tục tạo thực đơn
              </Link>
            </div>
          )}
        </div>
      )}
      {error && <Notice error>{error}</Notice>}
      <div className="commerce-grid credits-layout">
        <div>
          <section>
            <h2>Bạn đã có mã?</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                setMessage("");
                try {
                  const r = await api("credits/redeem", { code });
                  setMessage(r.message);
                  setCode("");
                  await refresh();
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label="Mã nạp lượt">
                <input
                  value={code}
                  autoComplete="off"
                  maxLength={40}
                  required
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="MP-…"
                />
              </Field>
              <button disabled={busy}>
                {busy ? "Đang kiểm tra mã…" : "Nạp lượt"}
              </button>
            </form>
          </section>
          <section className="credit-section">
            <h2>Mua gói lượt</h2>
            <p>Chọn gói, xác nhận thanh toán mô phỏng rồi nhận mã để nạp.</p>
            <div className="credit-products">
              {state.products.map((p) => (
                <article className="credit-product" key={p.id}>
                  <h3>{p.name}</h3>
                  <p>
                    <strong>{p.plan_credits}</strong> lượt tạo tuần
                    <br />
                    <strong>{p.swap_credits}</strong> lượt đổi món
                  </p>
                  <strong className="product-price">{currency(p.price)}</strong>
                  <p className="small">Giá demo · mua từng lần</p>
                  <button
                    className="secondary full"
                    onClick={() => {
                      setSelected(p);
                      setPurchaseKey(crypto.randomUUID());
                    }}
                  >
                    Chọn gói lượt
                  </button>
                </article>
              ))}
            </div>
          </section>
          <section className="credit-section">
            <h2>Hoặc nhận mã từ đơn meal kit</h2>
            <p>
              Mỗi đơn xác nhận mới trong demo tặng 1 lượt tạo tuần và số lượt
              đổi bằng số kit đã mua. Mã được lưu trong chi tiết đơn và danh
              sách dưới đây.
            </p>
            <Link className="btn secondary" href="/meal-kits">
              Chọn meal kit
            </Link>
          </section>
          <section className="credit-section">
            <h2>Mã của bạn</h2>
            {state.codes.length ? (
              state.codes.map((c) => (
                <CodeCard
                  key={c.id}
                  code={c}
                  onRedeem={async () => {
                    await refresh();
                    if (returnTo) {
                      setMessage(
                        "Đã nạp mã thành công! Bạn có thể tiếp tục tạo thực đơn.",
                      );
                    }
                  }}
                />
              ))
            ) : (
              <p>Bạn chưa có mã. Mua gói lượt hoặc đặt meal kit để nhận mã.</p>
            )}
          </section>
        </div>
        <aside className="summary">
          <h2>Thực đơn đã tạo</h2>
          {state.plans.length ? (
            <ul className="saved-plans">
              {state.plans.map((p) => (
                <li key={p.id}>
                  <Link href={`/plan/${p.id}`}>{p.title}</Link>
                  <small>
                    {p.meals} bữa ·{" "}
                    {new Intl.DateTimeFormat("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    }).format(new Date(p.created_at))}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="small">
              Thực đơn đầu tiên sẽ được lưu ở đây sau khi tạo.
            </p>
          )}
          <Link className="btn full" href={returnTo || "/planner"}>
            {returnTo ? "Tiếp tục tạo thực đơn" : "Tạo thực đơn tuần"}
          </Link>
          <h3>Lịch sử lượt gần đây</h3>
          {state.history.length ? (
            <ul className="credit-history">
              {state.history.map((h) => (
                <li key={h.id}>
                  <p>{h.description}</p>
                  <small>
                    {h.plan_delta !== 0
                      ? `${h.plan_delta > 0 ? "+" : ""}${h.plan_delta} lượt tạo tuần`
                      : h.kind === "FREE_PLAN"
                        ? "Lần đầu miễn phí"
                        : h.swap_delta === 0
                          ? "Không trừ lượt"
                          : ""}
                    {h.swap_delta !== 0
                      ? ` · ${h.swap_delta > 0 ? "+" : ""}${h.swap_delta} lượt đổi món`
                      : ""}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="small">Chưa có thay đổi số lượt.</p>
          )}
        </aside>
      </div>
      {selected && (
        <Drawer
          title="Xác nhận mua gói lượt"
          onClose={() => {
            if (!busy) setSelected(null);
          }}
        >
          <h3>{selected.name}</h3>
          <p>
            {selected.plan_credits} lượt tạo tuần + {selected.swap_credits} lượt
            đổi món.
          </p>
          <p className="product-price">{currency(selected.price)}</p>
          <Notice>
            Thanh toán mô phỏng. Không thu tiền thật, không tự động gia hạn. Sau
            xác nhận, bạn nhận mã để tự nạp vào tài khoản.
          </Notice>
          {error && <Notice error>{error}</Notice>}
          <button
            className="full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await api("credits/purchase", {
                  productId: selected.id,
                  requestId: purchaseKey,
                });
                await refresh();
                setMessage(
                  "Đã tạo giao dịch mô phỏng. Mã mới nằm trong “Mã của bạn”; nạp mã để cộng lượt.",
                );
                setSelected(null);
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Đang xác nhận…" : "Xác nhận mua mô phỏng"}
          </button>
        </Drawer>
      )}
    </div>
  );
}
