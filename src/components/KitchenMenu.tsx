"use client";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import type { Recipe, Kit } from "@/lib/types";
import {
  today,
  addDays,
  dateLabel,
  currency,
  weekStart,
  calculateMeal,
} from "@/lib/domain";
import {
  weeklyMenuQuantities,
  defaultKitchenConstraints,
  type KitchenConstraints,
} from "@/lib/weekly-menu";
import { api, errorText, Field, Notice } from "./ui";
import MenuMealPanel from "./MenuMealPanel";
const status = (r: Recipe) =>
  r.status === "SELLING"
    ? "Đang bán"
    : r.status === "RETIRED"
      ? "Đã ngừng dùng"
      : r.status === "PENDING"
        ? "Chờ duyệt"
        : r.status === "APPROVED"
          ? "Đã duyệt"
          : "Chờ bếp duyệt";
export default function KitchenMenu({
  data,
  refresh,
  editRecipe,
  editKit,
  newRecipe,
  newKit,
}: {
  data: ViewData;
  refresh: () => Promise<void>;
  editRecipe: (r: Recipe) => void;
  editKit: (k: Kit) => void;
  newRecipe: () => void;
  newKit: () => void;
}) {
  const defaultWeek = (() => {
    if (data.menus?.[0]?.start_day) return data.menus[0].start_day;
    const minW = weekStart(today());
    const maxW = weekStart(addDays(today(), 56));
    const stockWeeks = [
      ...new Set(
        (data.weeklyStock ?? [])
          .filter((s) => Number(s.actual ?? s.expected) > 0 && s.day)
          .map((s) => weekStart(s.day!))
          .filter((w) => w >= minW && w <= maxW),
      ),
    ].sort();
    return stockWeeks[0] ?? minW;
  })();
  const [tab, setTab] = useState("menu"),
    [view, setView] = useState("calendar"),
    [cycleId, setCycleId] = useState(""),
    [start, setStart] = useState(defaultWeek),
    [visibleDay, setVisibleDay] = useState(0),
    [portions, setPortions] = useState(20),
    [constraints, setConstraints] = useState<KitchenConstraints>(
      defaultKitchenConstraints,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("ALL");
  const [draftPrice, setDraftPrice] = useState(75000);
  const [chefSelections, setChefSelections] = useState<Record<string, string>>(
    {},
  );
  const [sourceMode, setSourceMode] = useState<
    "LIBRARY_FIRST" | "LIBRARY_ONLY" | "WEB_DISCOVERY"
  >("LIBRARY_ONLY");
  const [importText, setImportText] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importApprove, setImportApprove] = useState(true);
  const [importCreateMenu, setImportCreateMenu] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importPanelOpen, setImportPanelOpen] = useState(false);
  const [approveBusy, setApproveBusy] = useState(false);
  const libraryDishCount = data.recipes.filter(
    (r) => !r.data.menuSlot && r.status !== "RETIRED",
  ).length;
  async function submitRecipeImport(kind: "file" | "text") {
    setImportBusy(true);
    setError("");
    setMessage("");
    try {
      let response: Response;
      if (kind === "file") {
        if (!importFile) return;
        const form = new FormData();
        form.set("file", importFile);
        form.set("approve", String(importApprove));
        form.set("createWeeklyMenu", String(importCreateMenu));
        form.set("startDay", start);
        form.set("portions", String(portions));
        response = await fetch("/api/kitchen/recipes-import", {
          method: "POST",
          body: form,
        });
      } else {
        response = await fetch("/api/kitchen/recipes-import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: importText,
            price: draftPrice,
            approve: importApprove,
            createWeeklyMenu: importCreateMenu,
            startDay: start,
            portions,
          }),
        });
      }
      const res = await response.json();
      if (!response.ok) throw new Error(res.error || "Chưa nhập được danh sách món.");
      await refresh();
      if (res.cycleId) setCycleId(res.cycleId);
      setImportText("");
      setImportFile(null);
      setImportPanelOpen(false);
      const enrichedText = res.enrichedCount
        ? ` Đã tự điền Kcal cho ${res.enrichedCount} nguyên liệu từ file.`
        : "";
      const warnText = res.errors?.length
        ? ` (${res.errors.length} dòng bỏ qua vì thiếu nguyên liệu khớp kho: dòng ${res.errors[0].row})`
        : "";
      const menuText = res.weeklyEntriesCount
        ? ` Đã xếp ${res.weeklyEntriesCount} suất vào Menu tuần ${res.startDay}.`
        : "";
      setMessage(
        `Đã lưu ${res.count} món vào Thư viện công thức.${enrichedText}${menuText}${warnText}`,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setImportBusy(false);
    }
  }
  const chefChoices = data.recipes.filter(
    (r) => !r.data.menuSlot && r.status !== "DRAFT" && r.reviewed_at,
  );
  const cycle = data.menus?.find((m) => m.id === cycleId) ?? data.menus?.[0];
  const entries = cycle
    ? weeklyMenuQuantities(
        cycle.data.entries,
        data.recipes,
        data.weeklyStock ?? [],
        cycle.start_day,
      )
    : [];
  const proposedNames =
    cycle?.data.entries
      .filter((e) => e.option === 1)
      .map((e) => data.recipes.find((r) => r.id === e.recipeId)?.name)
      .filter(Boolean) ?? [];
  async function act(path: string, body: unknown, text: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api(path, body);
      if (result.needsReview) {
        setTab("recipes");
        setMessage(result.message);
        return;
      }
      if (result.cycle) setCycleId(result.cycle.id);
      await refresh();
      setMessage(text);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const visibleRecipes = data.recipes.filter(
    (r) =>
      r.name.toLocaleLowerCase("vi").includes(search.toLocaleLowerCase("vi")) &&
      (filter === "ALL" || r.status === filter),
  );
  const unapprovedVisible = visibleRecipes.filter(
    (r) => !["APPROVED", "SELLING", "RETIRED"].includes(r.status),
  );
  async function approveRecipes(recipeIds: string[]) {
    if (!recipeIds.length) return;
    setApproveBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/kitchen/recipes-approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipeIds }),
      });
      const res = await response.json();
      if (!response.ok) {
        throw new Error(res.error || "Không duyệt được công thức.");
      }
      await refresh();
      const skipNote = res.skippedCount
        ? ` (${res.skippedCount} món chưa đủ điều kiện nên giữ ở Chờ duyệt: ${res.errors?.[0]?.message ?? ""})`
        : "";
      setMessage(`Đã duyệt ${res.approvedCount} công thức.${skipNote}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setApproveBusy(false);
    }
  }
  function slotCard(day: string, meal: "LUNCH" | "DINNER") {
    const group = entries
      .filter((e) => e.day === day && e.meal === meal)
      .sort((a, b) => a.option - b.option);
    if (!group.length) return null;
    return (
      <section
        className="weekly-slot"
        key={day + meal}
        data-slot={day + "-" + meal}
      >
        <h3>
          {meal === "LUNCH" ? "Bữa trưa" : "Bữa tối"} <span>3 món</span>
        </h3>
        <p className="small">
          {group[0].portions} phần / bữa; khách nhận 1 món
        </p>
        {group.map((entry) => {
          const r = data.recipes.find((r) => r.id === entry.recipeId);
          if (!r) return null;
          let kcal = Math.round(r.data.baseKcal ?? 0);
          try {
            kcal = calculateMeal(r, data.ingredients, 1, {
              day,
              meal,
            }).kcal;
          } catch {
            // Keep fallback baseKcal if recipe references deleted ingredients
          }
          return (
            <div
              className="weekly-menu-option"
              key={entry.recipeId}
              data-option={entry.option}
            >
              <span className="menu-option-label">
                {entry.option === 1
                  ? r.data.menuOrigin === "CHEF"
                    ? "Món bếp ưu tiên"
                    : "Món đề xuất"
                  : "Đổi món " + (entry.option - 1)}
              </span>
              <button
                className="text-button recipe-name-button"
                disabled={busy}
                onClick={() => editRecipe(r)}
              >
                {r.name}
              </button>
              <span className="recipe-state">{status(r)}</span>
              <p className="small">
                {kcal} kcal · {r.data.minutes} phút · {currency(r.data.price)}
              </p>
              <details>
                <summary>Định lượng & kho</summary>
                <p className="small">
                  Kho đáp ứng {entry.suggestedPortions}/{entry.portions} phần.
                </p>
                <dl className="portion-parts">
                  {entry.parts.map((part) => {
                    const i = data.ingredients.find(
                      (i) => i.id === part.ingredientId,
                    );
                    return (
                      <div key={part.ingredientId}>
                        <dt>{i?.name ?? part.ingredientId}</dt>
                        <dd>
                          {part.quantity} {i?.unit} /{" "}
                          <strong>
                            {part.required} {i?.unit}
                          </strong>
                          {part.shortage > 0 && (
                            <span className="stock-shortage">
                              Thiếu {part.shortage} {i?.unit}
                            </span>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </details>
            </div>
          );
        })}
      </section>
    );
  }
  function renderImportPanel() {
    return (
      <section className="stock-import" aria-label="Nhập món từ Excel">
        <div className="section-head compact">
          <div>
            <h3>Nhập món ăn từ Excel vào Thư viện công thức</h3>
            <p className="small">
              Chọn file Excel hoặc CSV thực đơn 3 tab của bếp (tối đa 4 MB) để
              lưu tất cả món ăn cùng định lượng chuẩn và Kcal vào thư viện.
            </p>
          </div>
          <a
            className="button secondary"
            href="/api/kitchen/recipes-template"
            download
          >
            Tải file mẫu
          </a>
        </div>
        <div className="form-grid">
          <Field label="Chọn file thực đơn (.xlsx hoặc .csv)">
            <input
              type="file"
              accept=".xlsx,.csv"
              disabled={importBusy}
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
            />
          </Field>
          <div className="button-row">
            <button
              type="button"
              disabled={importBusy || !importFile}
              onClick={() => void submitRecipeImport("file")}
            >
              {importBusy ? "Đang nhập…" : "📥 Nhập vào Thư viện món ăn"}
            </button>
          </div>
        </div>
        <details className="menu-constraints">
          <summary>Tùy chọn thêm (dán danh sách nhanh / xếp lịch luôn)</summary>
          <div className="form-grid">
            <label className="check-line">
              <input
                type="checkbox"
                checked={importApprove}
                onChange={(e) => setImportApprove(e.target.checked)}
              />
              <span>Duyệt sẵn sau khi nhập</span>
            </label>
            <label className="check-line">
              <input
                type="checkbox"
                checked={importCreateMenu}
                onChange={(e) => setImportCreateMenu(e.target.checked)}
              />
              <span>Gán luôn vào Menu tuần ({start}) nếu file có lịch ngày</span>
            </label>
          </div>
          <Field label="Hoặc dán trực tiếp nội dung CSV / danh sách tên món">
            <textarea
              rows={3}
              placeholder={"Gà xào nấm rơm\nCá thu kho tộ"}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
          </Field>
          <button
            type="button"
            className="secondary"
            disabled={importBusy || !importText.trim()}
            onClick={() => void submitRecipeImport("text")}
          >
            {importBusy ? "Đang nhập…" : "Lưu nội dung vừa dán"}
          </button>
        </details>
      </section>
    );
  }
  return (
    <>
      <div className="kitchen-view-tabs" aria-label="Nội dung quản lý thực đơn">
        {[
          ["menu", "Menu tuần"],
          ["recipes", "Thư viện công thức"],
          ["kits", "Gói cho khách"],
        ].map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? "" : "secondary"}
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setError("");
              setMessage("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {tab === "menu" && (
        <>
          <section className="menu-generator">
            <div>
              <h2>Thực đơn 7 ngày</h2>
              <p>
                Bếp nhập các món làm sẵn từ Excel vào{" "}
                <strong>Thư viện công thức</strong> rồi xếp vào lịch 7 ngày (14
                bữa × 3 lựa chọn). Khi khách hoàn tất khảo sát, hệ thống tự quy
                đổi lượng nguyên liệu từng món theo Kcal mục tiêu và đẩy thẳng
                về đơn cho bếp chuẩn bị.
              </p>
              <div className="button-row">
                <button
                  type="button"
                  onClick={() => {
                    setTab("recipes");
                    setImportPanelOpen(true);
                  }}
                >
                  📥 Nhập món từ Excel vào Thư viện ({libraryDishCount} món)
                </button>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(
                  "kitchen/menu-generate",
                  {
                    startDay: start,
                    portions,
                    constraints,
                    draftPrice,
                    sourceMode,
                    chefSelections: Object.entries(chefSelections)
                      .filter(([, id]) => id)
                      .map(([key, recipeId]) => ({
                        day: key.split("|")[0],
                        meal: key.split("|")[1],
                        recipeId,
                      })),
                    requestId: crypto.randomUUID(),
                  },
                  "Đã tạo menu 7 ngày, 14 bữa, mỗi bữa 3 món để bếp duyệt.",
                );
              }}
            >
              <Field label="Tuần sử dụng · bắt đầu thứ Hai">
                <input
                  type="date"
                  required
                  min={weekStart(today())}
                  max={weekStart(addDays(today(), 56))}
                  step={7}
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    setChefSelections({});
                  }}
                />
              </Field>
              <Field label="Số phần dự kiến / bữa">
                <input
                  type="number"
                  required
                  min={1}
                  max={500}
                  value={portions}
                  onChange={(e) => setPortions(Number(e.target.value))}
                />
              </Field>
              <Field
                label={`Nguồn món để AI sắp lịch (hiện có ${libraryDishCount} món trong thư viện)`}
                hint={
                  sourceMode === "LIBRARY_ONLY" && libraryDishCount < 3
                    ? `Hiện có ${libraryDishCount}/3 món trong thư viện. Bấm “📥 Nhập thực đơn 3 tab / danh sách món” để thêm món trước.`
                    : undefined
                }
              >
                <select
                  value={sourceMode}
                  onChange={(e) =>
                    setSourceMode(e.target.value as typeof sourceMode)
                  }
                >
                  <option value="LIBRARY_ONLY">
                    Chỉ lấy trong danh sách món của bếp (nhanh, không kéo web)
                  </option>
                  <option value="LIBRARY_FIRST">
                    Ưu tiên danh sách món của bếp (thiếu mới kéo thêm web)
                  </option>
                  <option value="WEB_DISCOVERY">
                    Kéo món mới từ Món Ngon Mỗi Ngày
                  </option>
                </select>
              </Field>
              <div className="button-row">
                <button disabled={busy}>
                  {busy
                    ? "Đang xếp lịch từ danh sách món…"
                    : "Xếp lịch thực đơn tuần từ thư viện"}
                </button>
              </div>
              <details className="menu-constraints">
                <summary>
                  Món bếp muốn phục vụ · tùy chọn (
                  {Object.values(chefSelections).filter(Boolean).length}/14 bữa)
                </summary>
                <p>
                  Món bếp chọn đứng đầu ở đúng bữa đó; AI bổ sung hai món thay
                  thế. Để trống để AI gợi ý như thường. Mọi món vẫn kiểm tra kho
                  và ràng buộc.
                </p>
                <button type="button" className="secondary" onClick={newRecipe}>
                  Tự thêm công thức của bếp
                </button>
                {!chefChoices.length && (
                  <p className="small">
                    Thêm và duyệt công thức của bếp trước khi chọn vào menu.
                  </p>
                )}
                <div className="form-grid">
                  {Array.from({ length: 7 }, (_, index) =>
                    addDays(start, index),
                  ).flatMap((day) =>
                    (["LUNCH", "DINNER"] as const).map((meal) => (
                      <Field
                        key={day + meal}
                        label={`${dateLabel(day)} · ${meal === "LUNCH" ? "Trưa" : "Tối"}`}
                      >
                        <select
                          value={chefSelections[day + "|" + meal] ?? ""}
                          onChange={(e) =>
                            setChefSelections({
                              ...chefSelections,
                              [day + "|" + meal]: e.target.value,
                            })
                          }
                        >
                          <option value="">Để AI gợi ý</option>
                          {chefChoices.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} · {r.data.minutes} phút
                            </option>
                          ))}
                        </select>
                      </Field>
                    )),
                  )}
                </div>
              </details>
              <Field
                label="Giá dự kiến mỗi phần cho món mới (đ)"
                hint="Bếp chọn giá dự kiến tại đây và kiểm tra lại trước khi duyệt; nguồn công thức không cung cấp giá bán của bếp."
              >
                <input
                  type="number"
                  required
                  min={10000}
                  max={1000000}
                  step={1000}
                  value={draftPrice}
                  onChange={(e) => setDraftPrice(Number(e.target.value))}
                />
              </Field>
              <details className="menu-constraints">
                <summary>
                  Ràng buộc: tối đa {constraints.maxMinutes} phút ·{" "}
                  {currency(constraints.maxPrice)}/phần · {constraints.kcalMin}–
                  {constraints.kcalMax} kcal
                </summary>
                <div className="form-grid">
                  <Field
                    label="Tổng thời gian khách chuẩn bị + nấu tối đa (phút)"
                    hint="Giới hạn toàn bộ thời gian hoàn thiện tại nhà; bếp xác nhận thời gian sau sơ chế khi kit có thành phần làm sẵn."
                  >
                    <input
                      type="number"
                      required
                      min={5}
                      max={120}
                      value={constraints.maxMinutes}
                      onChange={(e) =>
                        setConstraints({
                          ...constraints,
                          maxMinutes: Number(e.target.value),
                        })
                      }
                    />
                  </Field>
                  <Field label="Giá tối đa / phần (đ)">
                    <input
                      type="number"
                      required
                      min={10000}
                      max={1000000}
                      step={1000}
                      value={constraints.maxPrice}
                      onChange={(e) =>
                        setConstraints({
                          ...constraints,
                          maxPrice: Number(e.target.value),
                        })
                      }
                    />
                  </Field>
                  <Field label="Kcal tối thiểu / phần">
                    <input
                      type="number"
                      required
                      min={0}
                      max={2000}
                      value={constraints.kcalMin}
                      onChange={(e) =>
                        setConstraints({
                          ...constraints,
                          kcalMin: Number(e.target.value),
                        })
                      }
                    />
                  </Field>
                  <Field label="Kcal tối đa / phần">
                    <input
                      type="number"
                      required
                      min={100}
                      max={3000}
                      value={constraints.kcalMax}
                      onChange={(e) =>
                        setConstraints({
                          ...constraints,
                          kcalMax: Number(e.target.value),
                        })
                      }
                    />
                  </Field>
                  <Field label="Kiểu ăn">
                    <select
                      value={constraints.diet}
                      onChange={(e) =>
                        setConstraints({
                          ...constraints,
                          diet: e.target.value as KitchenConstraints["diet"],
                        })
                      }
                    >
                      {[
                        ["TRADITIONAL", "Truyền thống"],
                        ["VEGETARIAN", "Ăn chay"],
                        ["VEGAN", "Thuần chay"],
                        ["PESCATARIAN", "Ăn cá, không ăn thịt"],
                        ["PALEO", "Paleo"],
                        ["MEDITERRANEAN", "Địa Trung Hải"],
                      ].map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Dị ứng / thành phần tránh"
                    hint="Phân cách bằng dấu phẩy. Kiểm tra cả thành phần trong sốt."
                  >
                    <input
                      value={constraints.avoid.join(", ")}
                      onChange={(e) =>
                        setConstraints({
                          ...constraints,
                          avoid: e.target.value
                            .split(",")
                            .map((v) => v.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="Ví dụ: Đậu nành, Mè"
                    />
                  </Field>
                </div>
              </details>
            </form>
            <p className="small">
              Soạn nháp từ dự kiến đúng ngày và gia vị còn tồn. Không đủ 3 món ở
              một bữa sẽ báo điều kiện đang vướng. Ba món là các phương án thay
              thế cho một bữa, không tính thành ba bữa.
            </p>
          </section>
          {!cycle ? (
            <div className="kitchen-empty">
              <h3>Chưa có thực đơn tuần</h3>
              <p>
                Nhập kho cho tuần cần dùng, đặt ràng buộc rồi tạo menu. Mọi công
                thức được giữ ở dạng nháp để bếp duyệt.
              </p>
            </div>
          ) : (
            <>
              <div className="menu-toolbar">
                <Field label="Thực đơn tuần">
                  <select
                    value={cycle.id}
                    onChange={(e) => {
                      setCycleId(e.target.value);
                      const selected = data.menus?.find(
                        (c) => c.id === e.target.value,
                      );
                      if (selected) {
                        setStart(selected.start_day);
                        setChefSelections(
                          Object.fromEntries(
                            (selected.data.chefSelections ?? []).map((e) => [
                              e.day + "|" + e.meal,
                              e.recipeId,
                            ]),
                          ),
                        );
                        setConstraints(selected.data.constraints);
                        setPortions(selected.data.entries[0]?.portions ?? 20);
                        setVisibleDay(0);
                      }
                    }}
                  >
                    {data.menus?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {dateLabel(c.start_day)} –{" "}
                        {dateLabel(addDays(c.start_day, 6))} ·{" "}
                        {c.published_days?.length
                          ? "Đã công bố " + c.published_days.length + "/7 ngày"
                          : "Bản nháp"}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="kitchen-view-tabs" aria-label="Cách xem menu">
                  <button
                    className={view === "calendar" ? "" : "secondary"}
                    aria-pressed={view === "calendar"}
                    onClick={() => setView("calendar")}
                  >
                    Theo lịch
                  </button>
                  <button
                    className={view === "cards" ? "" : "secondary"}
                    aria-pressed={view === "cards"}
                    onClick={() => setView("cards")}
                  >
                    Theo ô
                  </button>
                </div>
              </div>
              <MenuMealPanel
                key={cycle.id}
                data={data}
                cycle={cycle}
                refresh={refresh}
              />
              <p className="small">
                {cycle.data.aiStatus}. Bấm tên món để kiểm tra và duyệt. Nguyên
                liệu tươi tính đúng ngày; gia vị dùng dần được chuyển tồn. Khách
                xác nhận đơn mới giữ số lượng thực tế.
              </p>
              {new Set(proposedNames).size < 7 && (
                <Notice>
                  Tuần này có {new Set(proposedNames).size} món đề xuất khác
                  nhau nên sẽ có món lặp. Kéo thêm công thức hoặc bổ sung nguyên
                  liệu để tăng độ đa dạng.
                </Notice>
              )}
              <p className="small">
                Ràng buộc đã lưu: tối đa {cycle.data.constraints.maxMinutes}{" "}
                phút, {currency(cycle.data.constraints.maxPrice)}/phần,{" "}
                {cycle.data.constraints.kcalMin}–
                {cycle.data.constraints.kcalMax} kcal; tránh:{" "}
                {cycle.data.constraints.avoid.join(", ") || "không có"}.
              </p>
              {view === "calendar" ? (
                <>
                  <div
                    className="weekly-day-nav"
                    aria-label="Chọn ngày xem món"
                  >
                    {Array.from({ length: 7 }, (_, i) => (
                      <button
                        key={i}
                        className={visibleDay === i ? "" : "secondary"}
                        aria-label={dateLabel(addDays(cycle.start_day, i))}
                        aria-pressed={visibleDay === i}
                        onClick={() => setVisibleDay(i)}
                      >
                        {["T2", "T3", "T4", "T5", "T6", "T7", "CN"][i]}
                        <span>{addDays(cycle.start_day, i).slice(8, 10)}</span>
                      </button>
                    ))}
                  </div>
                  <div
                    className="menu-calendar weekly-calendar"
                    aria-label="Lịch menu 7 ngày"
                  >
                    {Array.from({ length: 7 }, (_, i) => (
                      <section
                        className={
                          "menu-day " + (i === visibleDay ? "is-selected" : "")
                        }
                        key={i}
                      >
                        <h2>{dateLabel(addDays(cycle.start_day, i))}</h2>
                        {slotCard(addDays(cycle.start_day, i), "LUNCH")}
                        {slotCard(addDays(cycle.start_day, i), "DINNER")}
                      </section>
                    ))}
                  </div>
                </>
              ) : (
                <div className="weekly-slots-grid">
                  {Array.from({ length: 14 }, (_, i) => (
                    <div key={i}>
                      <h2>
                        {dateLabel(addDays(cycle.start_day, Math.floor(i / 2)))}
                      </h2>
                      {slotCard(
                        addDays(cycle.start_day, Math.floor(i / 2)),
                        i % 2 ? "DINNER" : "LUNCH",
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
      {tab === "recipes" && (
        <>
          <div className="menu-toolbar">
            <Field label="Tìm công thức">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nhập tên món"
              />
            </Field>
            <Field label="Trạng thái công thức">
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="ALL">Tất cả</option>
                <option value="DRAFT">Chờ duyệt</option>
                <option value="APPROVED">Đã duyệt</option>
                <option value="SELLING">Đang bán</option>
              </select>
            </Field>
            <div className="button-row">
              {!!unapprovedVisible.length && (
                <button
                  type="button"
                  disabled={approveBusy}
                  onClick={() =>
                    void approveRecipes(unapprovedVisible.map((r) => r.id))
                  }
                >
                  {approveBusy
                    ? "Đang duyệt…"
                    : `✓ Duyệt hàng loạt (${unapprovedVisible.length} món)`}
                </button>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => setImportPanelOpen((v) => !v)}
              >
                {importPanelOpen
                  ? "Đóng khung nhập Excel"
                  : "📥 Nhập món từ Excel"}
              </button>
              <button type="button" className="secondary" onClick={newRecipe}>
                Thêm công thức
              </button>
            </div>
          </div>
          {importPanelOpen && renderImportPanel()}
          <p className="small">
            {visibleRecipes.length} công thức · mở món để kiểm tra định lượng và
            hướng dẫn nấu.
          </p>
          <div className="recipe-card-grid">
            {visibleRecipes.map((r) => (
              <article
                className="recipe-library-card"
                key={r.id}
                data-recipe-id={r.id}
              >
                <span
                  className={
                    "recipe-state " + (r.status === "DRAFT" ? "pending" : "")
                  }
                >
                  {status(r)}
                </span>
                <h2>{r.name}</h2>
                <p>
                  {r.data.minutes} phút · {r.data.parts.length} nguyên liệu
                </p>
                <p>
                  <strong>{currency(r.data.price)}</strong> / phần
                </p>
                {r.reviewed_at && (
                  <p className="small">
                    Bếp duyệt ngày{" "}
                    {new Date(r.reviewed_at).toLocaleDateString("vi-VN")}
                  </p>
                )}
                <div className="button-row">
                  <button
                    type="button"
                    disabled={
                      approveBusy ||
                      r.status === "APPROVED" ||
                      r.status === "SELLING" ||
                      r.status === "RETIRED"
                    }
                    onClick={() => void approveRecipes([r.id])}
                  >
                    {r.status === "APPROVED" || r.status === "SELLING"
                      ? "✓ Đã duyệt"
                      : "✓ Duyệt"}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => editRecipe(r)}
                  >
                    Chỉnh sửa
                  </button>
                </div>
              </article>
            ))}
          </div>
          {!visibleRecipes.length && (
            <div className="kitchen-empty">
              Không có công thức khớp. Thử tên khác hoặc chọn tất cả trạng thái.
            </div>
          )}
        </>
      )}
      {tab === "kits" && (
        <>
          <div className="section-head">
            <div>
              <h2>Gói có sẵn cho khách chọn</h2>
              <p className="small">
                Mỗi tuần có một gói 14 bữa. Khách thấy một món đề xuất; bấm đổi
                mới xem hai món còn lại.
              </p>
            </div>
            <button onClick={newKit}>Tạo gói riêng</button>
          </div>
          <div className="recipe-card-grid">
            {data.kits.map((k) => (
              <article className="recipe-library-card" key={k.id}>
                <span className="recipe-state">
                  {k.active ? "Đang mở bán" : "Tạm dừng"}
                </span>
                <h2>{k.name}</h2>
                <p>
                  {k.data.recipes.length} bữa ·{" "}
                  {k.data.schedule ? "Trưa và tối" : "Bữa tối"}
                </p>
                <p>{currency(k.data.price1)} / 1 phần mỗi bữa</p>
                <p>{currency(k.data.price2)} / 2 phần mỗi bữa</p>
                <details>
                  <summary>Xem các món trong gói</summary>
                  <ol>
                    {k.data.recipes.map((id, i) => (
                      <li key={i}>
                        {data.recipes.find((r) => r.id === id)?.name ??
                          "Món không còn trong thư viện"}
                      </li>
                    ))}
                  </ol>
                </details>
                <button className="secondary" onClick={() => editKit(k)}>
                  Chỉnh gói
                </button>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
