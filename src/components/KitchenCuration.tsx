"use client";
import { useEffect, useState } from "react";
import type { ViewData } from "@/lib/view";
import type { Recipe } from "@/lib/types";
import { api, errorText, Field, Notice } from "./ui";
import { addDays, currency, today, weekStart } from "@/lib/domain";
import { PACK_DAYS } from "@/lib/weekly-packs";
import {
  curationPackageTotals,
  type CurationEntry,
  type CuratedPackage,
} from "@/lib/curation-types";
import MenuMealPanel from "./MenuMealPanel";
export default function KitchenCuration({
  data,
  refresh,
  editRecipe,
  newRecipe,
  importRecipes,
}: {
  data: ViewData;
  refresh: () => Promise<void>;
  editRecipe: (r: Recipe) => void;
  newRecipe: () => void;
  importRecipes: () => void;
}) {
  const [start, setStart] = useState(weekStart(today()));
  const saved = data.curation?.weeks.find((w) => w.week_start === start);
  const seed = JSON.stringify(saved?.entries ?? []);
  const [entries, setEntries] = useState<CurationEntry[]>(() =>
    JSON.parse(seed),
  );
  useEffect(() => setEntries(JSON.parse(seed)), [seed, start]);
  const [tab, setTab] = useState("library"),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<CuratedPackage | null>(null),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [items, setItems] = useState<CurationEntry[]>([]);
  const recipes = data.recipes.filter((r) => !r.data.retiredMenu);
  const recipeIds = recipes
    .map((r) => r.id)
    .sort()
    .join("\n");
  useEffect(() => {
    const valid = new Set(recipeIds.split("\n"));
    setEntries((current) => current.filter((e) => valid.has(e.recipeId)));
    setItems((current) => current.filter((e) => valid.has(e.recipeId)));
  }, [recipeIds]);
  const selected = entries.map((e) => ({
    ...e,
    recipe: recipes.find((r) => r.id === e.recipeId),
  }));
  const packages = (data.curation?.packages ?? []).filter(
    (p) => p.week_start === start,
  );
  const totals = curationPackageTotals(items, recipes);
  const dirty = JSON.stringify(entries) !== seed;
  const cycle = data.menus?.find((c) => c.id === "manual-week-" + start);
  async function act(path: string, body: unknown, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(path, body);
      await refresh();
      setNotice(message);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function choose(r: Recipe) {
    setError("");
    if (entries.some((e) => e.recipeId === r.id)) {
      setEntries(entries.filter((e) => e.recipeId !== r.id));
      return;
    }
    if (entries.length >= 42) {
      setError("Tuần đã đủ 42 món. Bỏ một món trước khi chọn thêm.");
      return;
    }
    const slots = Array.from({ length: 14 }, (_, i) => ({
      dayIndex: Math.floor(i / 2),
      meal: i % 2 ? ("DINNER" as const) : ("LUNCH" as const),
    }));
    const slot =
      slots.find(
        (x) =>
          x.dayIndex === r.data.scheduledSlot?.dayIndex &&
          x.meal === r.data.scheduledSlot?.meal &&
          entries.filter((e) => e.dayIndex === x.dayIndex && e.meal === x.meal)
            .length < 3,
      ) ??
      slots.find(
        (x) =>
          entries.filter((e) => e.dayIndex === x.dayIndex && e.meal === x.meal)
            .length < 3,
      )!;
    setEntries([...entries, { recipeId: r.id, ...slot }]);
  }
  function move(id: string, dayIndex: number, meal: "LUNCH" | "DINNER") {
    if (
      entries.filter(
        (e) => e.recipeId !== id && e.dayIndex === dayIndex && e.meal === meal,
      ).length >= 3
    ) {
      setError("Bữa này đã đủ 3 món. Chuyển bớt món trước.");
      return;
    }
    setEntries(
      entries.map((e) => (e.recipeId === id ? { ...e, dayIndex, meal } : e)),
    );
  }
  async function remove(r: Recipe) {
    if (
      !window.confirm(
        "Xóa công thức “" +
          r.name +
          "” khỏi thư viện? Gói dùng món này sẽ tạm ẩn; lịch sử đơn được giữ.",
      )
    )
      return;
    await act(
      "kitchen/recipe-delete",
      { recipes: [{ id: r.id, version: r.version }] },
      "Đã xóa công thức khỏi thư viện.",
    );
  }
  function editPackage(p?: CuratedPackage) {
    setEditing(p ?? null);
    setName(p?.name ?? "");
    setDescription(p?.description ?? "");
    setItems(
      p?.entries.map(({ recipeId, dayIndex, meal }) => ({
        recipeId,
        dayIndex,
        meal,
      })) ?? [],
    );
    setTab("packages");
  }
  function slotItem(
    dayIndex: number,
    meal: "LUNCH" | "DINNER",
    recipeId: string,
  ) {
    setItems([
      ...items.filter((e) => e.dayIndex !== dayIndex || e.meal !== meal),
      ...(recipeId ? [{ dayIndex, meal, recipeId }] : []),
    ]);
  }
  async function savePackage(active: boolean) {
    const ok = await act(
      "kitchen/curation-package",
      {
        id: editing?.id,
        revision: editing?.revision ?? 0,
        weekStart: start,
        name,
        description,
        entries: items,
        active,
      },
      active ? "Đã duyệt và công bố gói cho tuần đã chọn." : "Đã lưu gói nháp.",
    );
    if (ok) {
      setEditing(null);
      setName("");
      setDescription("");
      setItems([]);
    }
  }
  return (
    <section className="curation-workspace">
      <div className="section-head">
        <div>
          <h2>Bếp chọn món và biên soạn gói tuần</h2>
          <p>
            Chọn món từ thư viện, xếp 3 món mỗi bữa, rồi ghép các gói trưa và
            tối.
          </p>
        </div>
        <div className="button-row">
          <button onClick={newRecipe}>Thêm công thức</button>
          <button className="secondary" onClick={importRecipes}>
            Nhập Excel
          </button>
        </div>
      </div>
      <Field label="Tuần áp dụng · thứ Hai">
        <input
          type="date"
          value={start}
          min={weekStart(today())}
          max={addDays(weekStart(today()), 56)}
          step={7}
          onChange={(e) => {
            setStart(e.target.value);
            setEditing(null);
            setName("");
            setDescription("");
            setItems([]);
            setError("");
            setNotice("");
          }}
        />
      </Field>
      <div className="curation-summary">
        <strong>{entries.length}/42 món đã chọn</strong>
        <span>
          {start} → {addDays(start, 6)}
        </span>
        {dirty && <span>Chưa lưu thay đổi</span>}
        <button
          disabled={busy || !dirty}
          onClick={() =>
            void act(
              "kitchen/curation-week",
              { weekStart: start, revision: saved?.revision ?? 0, entries },
              "Đã lưu danh sách món của tuần. Các gói cần kiểm tra lại sau khi đổi danh sách.",
            )
          }
        >
          Lưu danh sách tuần
        </button>
      </div>
      <nav className="button-row" aria-label="Biên soạn tuần">
        {[
          ["library", "Thư viện món"],
          ["selected", "42 món của tuần"],
          ["packages", "Tạo gói đồ ăn"],
        ].map(([key, label]) => (
          <button
            key={key}
            className={tab === key ? "" : "secondary"}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && <Notice error>{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {tab === "library" && (
        <>
          <div className="menu-toolbar">
            <Field label="Tìm món trong thư viện">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </Field>
            <button
              className="danger-button"
              disabled={busy || !recipes.length}
              onClick={() => {
                if (
                  window.prompt(
                    "Nhập XÓA TẤT CẢ để dọn thư viện. Giữ lịch sử đơn, dừng các gói và menu cũ.",
                  ) === "XÓA TẤT CẢ"
                )
                  void act(
                    "kitchen/recipe-delete",
                    {
                      all: true,
                      recipes: recipes.map((r) => ({
                        id: r.id,
                        version: r.version,
                      })),
                    },
                    "Đã dọn thư viện để nhập lại.",
                  );
              }}
            >
              Xóa hết công thức
            </button>
          </div>
          {!recipes.length ? (
            <div className="kitchen-empty">
              <h3>Thư viện đang trống</h3>
              <p>
                Nhập lại file Excel hoặc thêm công thức mới, sau đó chọn 42 món
                cho tuần.
              </p>
              <button onClick={importRecipes}>Nhập thư viện từ Excel</button>
            </div>
          ) : (
            <div className="recipe-card-grid curation-recipe-grid">
              {recipes
                .filter((r) =>
                  r.name
                    .toLocaleLowerCase("vi")
                    .includes(search.toLocaleLowerCase("vi")),
                )
                .map((r) => (
                  <article
                    className="recipe-library-card curation-recipe-card"
                    key={r.id}
                  >
                    <img src={r.data.image} alt={r.name} loading="lazy" />
                    <div>
                      <h3>{r.name}</h3>
                      {r.data.dishCode && (
                        <p className="small">{r.data.dishCode}</p>
                      )}
                      <p>
                        {currency(r.data.price)} / phần · {r.data.minutes} phút
                      </p>
                      <p className="small">
                        {r.reviewed_at ? "Đã duyệt" : "Cần bếp duyệt"} · phiên
                        bản {r.version}
                      </p>
                      <div className="button-row">
                        <button
                          aria-pressed={entries.some(
                            (e) => e.recipeId === r.id,
                          )}
                          onClick={() => choose(r)}
                        >
                          {entries.some((e) => e.recipeId === r.id)
                            ? "Bỏ chọn"
                            : "Chọn cho tuần"}
                        </button>
                        <button
                          className="secondary"
                          onClick={() => editRecipe(r)}
                        >
                          Tinh chỉnh món
                        </button>
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => void remove(r)}
                        >
                          Xóa công thức
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
            </div>
          )}
        </>
      )}
      {tab === "selected" && (
        <>
          <div className="curation-slot-counts">
            {PACK_DAYS.map((day, d) => (
              <div key={day}>
                <strong>
                  {day} · {addDays(start, d).slice(8)}/
                  {addDays(start, d).slice(5, 7)}
                </strong>
                <span>
                  Trưa{" "}
                  {
                    entries.filter(
                      (e) => e.dayIndex === d && e.meal === "LUNCH",
                    ).length
                  }
                  /3 · Tối{" "}
                  {
                    entries.filter(
                      (e) => e.dayIndex === d && e.meal === "DINNER",
                    ).length
                  }
                  /3
                </span>
              </div>
            ))}
          </div>
          {!entries.length ? (
            <p className="kitchen-empty">
              Chưa chọn món nào. Mở Thư viện món để chọn.
            </p>
          ) : (
            <div className="recipe-card-grid curation-recipe-grid">
              {selected.map(
                ({ recipe: r, ...e }) =>
                  r && (
                    <article
                      className="recipe-library-card curation-recipe-card"
                      key={r.id}
                    >
                      <img src={r.data.image} alt={r.name} loading="lazy" />
                      <div>
                        <h3>{r.name}</h3>
                        {r.data.dishCode && (
                          <p className="small">{r.data.dishCode}</p>
                        )}
                        <div className="form-grid">
                          <Field label={"Ngày của " + r.name}>
                            <select
                              value={e.dayIndex}
                              onChange={(x) =>
                                move(r.id, Number(x.target.value), e.meal)
                              }
                            >
                              {PACK_DAYS.map((day, d) => (
                                <option key={day} value={d}>
                                  {day}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label={"Bữa của " + r.name}>
                            <select
                              value={e.meal}
                              onChange={(x) =>
                                move(
                                  r.id,
                                  e.dayIndex,
                                  x.target.value as "LUNCH" | "DINNER",
                                )
                              }
                            >
                              <option value="LUNCH">Trưa</option>
                              <option value="DINNER">Tối</option>
                            </select>
                          </Field>
                        </div>
                        <button
                          className="secondary"
                          onClick={() => editRecipe(r)}
                        >
                          Tinh chỉnh định lượng
                        </button>
                        <button
                          className="text-button"
                          onClick={() => choose(r)}
                        >
                          Bỏ khỏi tuần
                        </button>
                      </div>
                    </article>
                  ),
              )}
            </div>
          )}
          {cycle && (
            <details className="curation-review">
              <summary>Duyệt từng bữa, kiểm tra kho và mở bán</summary>
              <MenuMealPanel
                key={cycle.id}
                data={data}
                cycle={cycle}
                refresh={refresh}
              />
            </details>
          )}
        </>
      )}
      {tab === "packages" && (
        <>
          <div className="section-head">
            <h3>Các gói của tuần</h3>
            <button className="secondary" onClick={() => editPackage()}>
              Tạo gói mới
            </button>
          </div>
          <div className="curation-package-list">
            {packages.map((p) => (
              <article key={p.id}>
                <h3>{p.name}</h3>
                <p>{p.description}</p>
                <p>
                  {currency(p.price)} / tuần ·{" "}
                  {p.active && !p.needsReview
                    ? "Đã công bố"
                    : "Nháp / cần duyệt lại"}
                </p>
                <button className="secondary" onClick={() => editPackage(p)}>
                  Chỉnh gói
                </button>
              </article>
            ))}
          </div>
          <form
            className="curation-package-editor"
            onSubmit={(e) => {
              e.preventDefault();
              const action = (e.nativeEvent as SubmitEvent)
                .submitter as HTMLButtonElement;
              void savePackage(action.value === "publish");
            }}
          >
            <h3>{editing ? "Chỉnh gói" : "Gói mới"}</h3>
            {dirty && (
              <Notice error>Lưu danh sách tuần trước khi ghép gói.</Notice>
            )}
            <Field label="1. Tên gói">
              <input
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="2. Mô tả gói">
              <textarea
                required
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <h4>Chọn món cố định cho từng ngày</h4>
            <div className="curation-package-days">
              {PACK_DAYS.map((day, d) => (
                <div key={day}>
                  <strong>{day}</strong>
                  {(["LUNCH", "DINNER"] as const).map((meal) => (
                    <Field
                      key={meal}
                      label={day + " · " + (meal === "LUNCH" ? "Trưa" : "Tối")}
                    >
                      <select
                        value={
                          items.find((e) => e.dayIndex === d && e.meal === meal)
                            ?.recipeId ?? ""
                        }
                        onChange={(e) => slotItem(d, meal, e.target.value)}
                      >
                        <option value="">Chọn món từ danh sách tuần</option>
                        {(saved?.entries ?? [])
                          .filter((e) => e.dayIndex === d && e.meal === meal)
                          .map((e) => (
                            <option key={e.recipeId} value={e.recipeId}>
                              {recipes.find((r) => r.id === e.recipeId)?.name ??
                                "Món đã xóa"}
                            </option>
                          ))}
                      </select>
                    </Field>
                  ))}
                </div>
              ))}
            </div>
            <h4>3. Giá gói theo ngày · tự cộng từ giá món</h4>
            <div className="curation-prices">
              {totals.dailyPrices.map((d) => (
                <div key={d.dayIndex}>
                  <span>{PACK_DAYS[d.dayIndex]}</span>
                  <strong>{currency(d.price)}</strong>
                </div>
              ))}
              <div>
                <span>Tổng 7 ngày · 1 người</span>
                <strong>{currency(totals.price)}</strong>
              </div>
            </div>
            <h4>4. Hình tổng hợp từ món đã chọn</h4>
            {totals.images.length ? (
              <div
                className="curation-collage"
                data-count={totals.images.length}
              >
                {totals.images.map((src) => (
                  <img key={src} src={src} alt="Món trong gói" />
                ))}
              </div>
            ) : (
              <p>Chọn món để tự ghép ảnh gói.</p>
            )}
            <div className="button-row">
              <button
                value="draft"
                className="secondary"
                disabled={busy || dirty}
              >
                Lưu gói nháp
              </button>
              <button
                value="publish"
                disabled={
                  busy || dirty || entries.length !== 42 || items.length !== 14
                }
              >
                Duyệt & công bố gói
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
