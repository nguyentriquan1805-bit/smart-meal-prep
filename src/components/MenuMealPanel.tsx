"use client";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import type { MenuCycle } from "@/lib/kitchen-menu";
import { today, dateLabel } from "@/lib/domain";
import { api, errorText, Field, Notice, Drawer } from "./ui";

const content: Record<string, string> = {
  DRAFT: "Nháp",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt nội dung",
  NEEDS_REVIEW: "Cần kiểm tra lại",
};
const sale: Record<string, string> = {
  WAITING_STOCK: "Chờ hàng",
  WAITING_RECONCILIATION: "Chờ đối chiếu lại kho",
  READY: "Sẵn sàng",
  OPEN: "Đang mở bán",
  PAUSED: "Tạm dừng",
  SOLD_OUT: "Hết phần",
  CLOSED: "Đã chốt",
};
export default function MenuMealPanel({
  data,
  cycle,
  refresh,
}: {
  data: ViewData;
  cycle: MenuCycle;
  refresh: () => Promise<void>;
}) {
  const entryDays = [...new Set(cycle.data.entries.map((e) => e.day))].sort();
  const [day, setDay] = useState(
      entryDays.find((d) => d >= today()) ?? entryDays[0] ?? cycle.start_day,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [confirmed, setConfirmed] = useState<Record<string, boolean>>({}),
    [config, setConfig] = useState<"LUNCH" | "EVENING" | null>(null);
  async function act(
    meal: "LUNCH" | "DINNER",
    action: string,
    extra: object = {},
  ) {
    const state = data.menuMeals?.find(
      (r) => r.cycle_id === cycle.id && r.day === day && r.meal === meal,
    );
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(
        action === "REGENERATE"
          ? "kitchen/menu-regenerate"
          : "kitchen/menu-meal",
        {
          id: cycle.id,
          day,
          meal,
          version: state?.version ?? 1,
          requestId: crypto.randomUUID(),
          action,
          confirmed: !!confirmed[meal],
          ...extra,
        },
      );
      await refresh();
      setConfirmed({});
      setMessage(
        "Đã cập nhật " + (meal === "LUNCH" ? "bữa trưa" : "bữa tối") + ".",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="meal-review-panel"
      aria-label="Duyệt và mở bán từng bữa"
    >
      <div className="section-head">
        <div>
          <h2>Duyệt nội dung · mở bán từng bữa</h2>
          <p>
            Thực đơn tuần đã duyệt được xem trước. Mở bán từng bữa cần thực
            nhập, giờ nhận đơn và năng lực của ca.
          </p>
        </div>
        <Field label="Ngày kiểm tra">
          <select
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setConfirmed({});
              setError("");
            }}
          >
            {entryDays.map((d) => (
              <option key={d} value={d}>
                {dateLabel(d)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      <div className="meal-review-grid">
        {(["LUNCH", "DINNER"] as const).map((meal) => {
          const state = data.menuMeals?.find(
            (r) => r.cycle_id === cycle.id && r.day === day && r.meal === meal,
          );
          const shift = meal === "LUNCH" ? "LUNCH" : "EVENING",
            service = data.shifts.find(
              (r) => r.day === day && r.shift === shift,
            );
          const entries = cycle.data.entries
            .filter((e) => e.day === day && e.meal === meal)
            .sort((a, b) => a.option - b.option);
          const hasThree =
            entries.length === 3 &&
            new Set(entries.map((e) => e.recipeId)).size === 3 &&
            entries.every((e) => data.recipes.some((r) => r.id === e.recipeId));
          return (
            <article className="meal-review-card" key={day + meal}>
              <h3>{meal === "LUNCH" ? "Bữa trưa" : "Bữa tối"}</h3>
              <p>
                <strong>{content[state?.content_status ?? "DRAFT"]}</strong> ·{" "}
                {sale[state?.sale_status ?? "WAITING_STOCK"]}
              </p>
              <ol>
                {entries.map((e) => {
                  const r = data.recipes.find((r) => r.id === e.recipeId);
                  return (
                    <li key={e.option}>
                      <strong>{r?.name ?? "Thiếu công thức"}</strong>
                      <small>
                        Phiên bản {r?.version} ·{" "}
                        {r?.reviewed_at ? "đã duyệt" : "chưa duyệt"} ·{" "}
                        {e.option === 1 ? "đề xuất" : "thay thế"}
                      </small>
                    </li>
                  );
                })}
              </ol>
              <p className="small">
                {service?.cutoff_at
                  ? `Chốt đơn ${new Date(service.cutoff_at).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })} · ${service.booked_servings ?? 0}/${service.capacity_servings} phần · ${service.booked}/${service.capacity} lượt giao`
                  : "Chưa cấu hình giờ và năng lực ca."}
              </p>
              {data.permissions?.includes("MANAGE") && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => setConfig(shift)}
                >
                  Cấu hình ca
                </button>
              )}
              {hasThree ? (
                <>
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={!!confirmed[meal]}
                      disabled={busy}
                      onChange={(e) =>
                        setConfirmed({ ...confirmed, [meal]: e.target.checked })
                      }
                    />
                    Tôi đã kiểm tra ba món, định lượng, dị ứng và hướng dẫn của
                    bữa này.
                  </label>
                  <div className="button-row">
                    <button
                      disabled={
                        busy ||
                        !confirmed[meal] ||
                        state?.sale_status === "OPEN"
                      }
                      onClick={() => void act(meal, "APPROVE")}
                    >
                      Duyệt nội dung bữa
                    </button>
                    <button
                      disabled={
                        busy ||
                        !confirmed[meal] ||
                        state?.content_status !== "APPROVED" ||
                        state.sale_status === "OPEN"
                      }
                      onClick={() => void act(meal, "OPEN")}
                    >
                      Mở bán bữa
                    </button>
                    {state?.sale_status === "OPEN" && (
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => void act(meal, "PAUSE")}
                      >
                        Tạm dừng bán
                      </button>
                    )}
                    {state && (
                      <button
                        className="secondary"
                        disabled={busy || state.sale_status === "CLOSED"}
                        onClick={() => void act(meal, "CLOSE")}
                      >
                        Chốt bữa
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <Notice error>
                  Bữa này chưa đủ ba món trong thư viện. Hoàn thiện menu trước
                  khi gửi duyệt hoặc mở bán.
                </Notice>
              )}
              <details>
                <summary>Thay một món / tạo lại bữa / sửa số phần</summary>
                <button
                  className="secondary"
                  disabled={busy || !hasThree || state?.sale_status === "OPEN"}
                  onClick={() => void act(meal, "REGENERATE")}
                >
                  Tạo lại gợi ý bữa này
                </button>
                <p className="small">
                  Tạm dừng bữa trước khi sửa. Các bữa khác giữ nguyên; bữa này
                  cần duyệt lại.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void act(meal, "REPLACE", {
                      option: Number(f.get("option")),
                      recipeId: String(f.get("recipe")),
                    });
                  }}
                >
                  <Field label="Vị trí">
                    <select name="option">
                      {entries.map((e) => (
                        <option key={e.option} value={e.option}>
                          {e.option === 1
                            ? "Món đề xuất"
                            : "Món thay thế " + (e.option - 1)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Món trong thư viện">
                    <select name="recipe" required>
                      <option value="">Chọn món</option>
                      {data.recipes
                        .filter((r) => !r.data.menuSlot)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} · v{r.version}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <button disabled={busy || state?.sale_status === "OPEN"}>
                    Thay món đã chọn
                  </button>
                </form>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(meal, "PORTIONS", {
                      portions: Number(
                        new FormData(e.currentTarget).get("portions"),
                      ),
                    });
                  }}
                >
                  <Field label="Tổng số phần của bữa">
                    <input
                      key={entries[0]?.portions}
                      name="portions"
                      type="number"
                      min={1}
                      max={500}
                      required
                      defaultValue={entries[0]?.portions ?? 1}
                    />
                  </Field>
                  <button disabled={busy || state?.sale_status === "OPEN"}>
                    Lưu số phần
                  </button>
                </form>
              </details>
            </article>
          );
        })}
      </div>
      {config && (
        <Drawer
          title={`Cấu hình ca ${config === "LUNCH" ? "trưa" : "tối"} · ${dateLabel(day)}`}
          onClose={() => setConfig(null)}
        >
          <ServiceForm
            day={day}
            shift={config}
            service={data.shifts.find(
              (r) => r.day === day && r.shift === config,
            )}
            save={async (body) => {
              await api("kitchen/service-configure", body);
              await refresh();
              setConfig(null);
            }}
          />
        </Drawer>
      )}
    </section>
  );
}
export function ServiceForm({
  day,
  shift,
  service,
  save,
}: {
  day: string;
  shift: string;
  service: ViewData["shifts"][number] | undefined;
  save: (body: object) => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const local = (v?: string) =>
    v ? new Date(Date.parse(v) + 7 * 3600000).toISOString().slice(0, 16) : "";
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const f = new FormData(e.currentTarget);
        const stamp = (name: string) => String(f.get(name)) + ":00+07:00";
        try {
          await save({
            day,
            shift,
            version: service?.configuration_version ?? 1,
            capacity: Number(f.get("capacity")),
            capacityServings: Number(f.get("servings")),
            opens: stamp("opens"),
            cutoff: stamp("cutoff"),
            prep: stamp("prep"),
            handoff: stamp("handoff"),
            handoffEnd: stamp("handoffEnd"),
          });
        } catch (e) {
          setError(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>
        Nhập giờ vận hành thực tế theo giờ Việt Nam. Năng lực chia phần và lượt
        giao được kiểm tra riêng.
      </p>
      {(
        [
          ["opens", "Mở nhận đơn", service?.opens_at],
          ["cutoff", "Chốt nhận đơn", service?.cutoff_at],
          ["prep", "Bắt đầu chuẩn bị", service?.prep_at],
          ["handoff", "Bắt đầu bàn giao", service?.handoff_at],
          ["handoffEnd", "Kết thúc bàn giao", service?.handoff_end_at],
        ] as const
      ).map(([name, label, value]) => (
        <Field key={name} label={label}>
          <input
            name={name}
            type="datetime-local"
            required
            defaultValue={local(value)}
          />
        </Field>
      ))}
      <Field label="Năng lực chia phần">
        <input
          name="servings"
          type="number"
          min={1}
          required
          defaultValue={service?.capacity_servings ?? ""}
        />
      </Field>
      <Field label="Năng lực lượt giao">
        <input
          name="capacity"
          type="number"
          min={1}
          required
          defaultValue={service?.capacity ?? ""}
        />
      </Field>
      {error && <Notice error>{error}</Notice>}
      <button disabled={busy}>{busy ? "Đang lưu…" : "Lưu cấu hình ca"}</button>
    </form>
  );
}
