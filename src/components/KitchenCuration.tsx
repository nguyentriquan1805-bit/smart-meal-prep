"use client";
import { useEffect, useState } from "react";
import type { ViewData } from "@/lib/view";
import type { Recipe } from "@/lib/types";
import { api, errorText, Field, Notice } from "./ui";
import { addDays, currency, today, weekStart } from "@/lib/domain";
import { PACK_DAYS } from "@/lib/weekly-packs";
import {
  curationPackageTotals,
  addRecipesToWeek,
  type CurationEntry,
  type CuratedPackage,
} from "@/lib/curation-types";
import MenuMealPanel from "./MenuMealPanel";
import WeekRecipePicker from "./WeekRecipePicker";
import PackageImageEditor from "./PackageImageEditor";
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
  const [weeklyOnly, setWeeklyOnly] = useState(false);
  const currentWeek = weekStart(today());
  const nextWeek = addDays(currentWeek, 7);
  const nextTargetWeek = addDays(start, 7);
  const readOnly = start < currentWeek;
  const existingWeeks = (data.curation?.weeks ?? []).map((week) => week.week_start);
  const [editing, setEditing] = useState<CuratedPackage | null>(null),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [packageImages, setPackageImages] = useState<string[]>([]),
    [uploading, setUploading] = useState(false),
    [items, setItems] = useState<CurationEntry[]>([]);
  useEffect(() => {
    setEditing(null);
    setName("");
    setDescription("");
    setItems([]);
    setPackageImages([]);
  }, [start]);
  const recipes = data.recipes.filter((r) => !r.data.retiredMenu);
  const filteredRecipes = recipes.filter((r) =>
    (!weeklyOnly || (saved?.entries ?? []).some((entry) => entry.recipeId === r.id)) &&
    r.name.toLocaleLowerCase("vi").includes(search.toLocaleLowerCase("vi")),
  );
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
  const weekRecipes = (saved?.entries ?? []).flatMap((entry) => {
    const recipe = recipes.find((recipe) => recipe.id === entry.recipeId);
    return recipe ? [recipe] : [];
  });
  const dirty = JSON.stringify(entries) !== seed;
  const weekPublished =
    !!saved?.direct_sale && !!saved.reviewed_at && !saved.needsReview && !dirty;
  const missingMeals = (list: CurationEntry[]) =>
    PACK_DAYS.flatMap((day, dayIndex) =>
      (["LUNCH", "DINNER"] as const)
        .filter(
          (meal) =>
            !list.some(
              (item) => item.dayIndex === dayIndex && item.meal === meal,
            ),
        )
        .map((meal) => `${day} · ${meal === "LUNCH" ? "Trưa" : "Tối"}`),
    );
  const missing = missingMeals(items);
  const pendingRecipes = [
    ...new Set(items.map((item) => item.recipeId)),
  ].flatMap((id) => {
    const recipe = recipes.find((recipe) => recipe.id === id);
    return !recipe ||
      !recipe.reviewed_at ||
      !recipe.reviewed_by ||
      !["APPROVED", "SELLING"].includes(recipe.status)
      ? [recipe?.name ?? "Món đã xóa"]
      : [];
  });
  const packageBlockers = [
    ...(dirty || !saved ? ["Lưu danh sách tuần trước khi công bố gói."] : []),
    ...(entries.length !== 42
      ? [`Danh sách tuần đang có ${entries.length}/42 món.`]
      : []),
    ...(missing.length ? [`Gói còn thiếu bữa: ${missing.join(", ")}.`] : []),
    ...(pendingRecipes.length
      ? [`Công thức cần duyệt: ${pendingRecipes.join(", ")}.`]
      : []),
  ];
  const cycle = data.menus?.find((c) => c.id === "manual-week-" + start);
  async function act(
    path: string,
    body: unknown,
    message: string,
    onSuccess?: (result: { id: string; revision?: number }) => void,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api(path, body);
      await refresh();
      onSuccess?.(result);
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
    setEntries(addRecipesToWeek(entries, [r]));
  }
  function chooseAll() {
    const next = addRecipesToWeek(entries, filteredRecipes);
    setEntries(next);
    setError("");
    const remaining = filteredRecipes.filter(
      (recipe) => !next.some((entry) => entry.recipeId === recipe.id),
    ).length;
    setNotice(
      `Đã chọn thêm ${next.length - entries.length} món, tổng cộng ${next.length}/42 món. ${remaining ? `${remaining} món chưa được chọn vì tuần đã đủ 42 món. ` : ""}Bấm “Lưu danh sách tuần” để lưu.`,
    );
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
    setPackageImages(p?.packageImages ?? []);
    setError("");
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
    if (readOnly) return;
    const ok = await act(
      "kitchen/curation-package",
      {
        id: editing?.id,
        revision: editing?.revision ?? 0,
        weekStart: start,
        name,
        description,
        entries: items,
        packageImages,
        active,
      },
      active
        ? "Đã duyệt và công bố gói cho tuần đã chọn."
        : "Đã lưu gói nháp. Bạn có thể tiếp tục chỉnh sửa và công bố tại đây.",
      (result) => {
        if (!active)
          setEditing({
            id: result.id,
            revision: result.revision ?? (editing ? editing.revision + 1 : 1),
            week_start: start,
            name,
            description,
            active: false,
            packageImages,
            ...totals,
            images: [...new Set([...packageImages, ...totals.images])],
            entries: items.map((item) => ({
              ...item,
              version: recipes.find((recipe) => recipe.id === item.recipeId)!
                .version,
            })),
            recipes: recipes.filter((recipe) =>
              items.some((item) => item.recipeId === recipe.id),
            ),
            needsReview: missing.length > 0 || pendingRecipes.length > 0,
          });
      },
    );
    if (ok && active) {
      setEditing(null);
      setName("");
      setDescription("");
      setPackageImages([]);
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
      <Field label="Hiển thị món ăn và gói theo tuần">
        <select value={start} onChange={(e) => { setStart(e.target.value); setWeeklyOnly(true); }}>
          {[...new Set([currentWeek, nextWeek, ...existingWeeks, start])].sort().map((week) => (
            <option key={week} value={week}>
              {week === currentWeek ? "Tuần hiện tại · " : week === nextWeek ? "Tuần tiếp theo · " : ""}
              {week} → {addDays(week, 6)}
            </option>
          ))}
        </select>
      </Field>
      <button type="button" className="secondary" aria-pressed={weeklyOnly}
        onClick={() => { setWeeklyOnly(!weeklyOnly); setTab("library"); }}>
        {weeklyOnly ? "Xem toàn bộ thư viện món" : "Chỉ hiện món của tuần đã chọn"}
      </button>
      {readOnly && <p className="small">Tuần đã kết thúc. Bạn vẫn có thể xem các món và gói đã lưu.</p>}
      <div className="curation-summary">
        <strong>{entries.length}/42 món đã chọn</strong>
        <span>
          {start} → {addDays(start, 6)}
        </span>
        {dirty && <span>Chưa lưu thay đổi</span>}
        <button
          disabled={busy || !dirty || readOnly}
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
        <button
          type="button"
          disabled={
            busy || dirty || !saved || entries.length === 0 || weekPublished || readOnly
          }
          title={
            weekPublished
              ? "Thực đơn đang hiển thị và nhận đặt."
              : dirty
                ? "Lưu danh sách tuần trước khi duyệt."
                : "Hiển thị các món đã chọn và mở bán ngay."
          }
          onClick={() =>
            void act(
              "kitchen/curation-week-review",
              { weekStart: start, revision: saved?.revision, confirmed: true },
              "Đã hiển thị thực đơn và mở bán ngay.",
            )
          }
        >
          {weekPublished ? "Đã hiển thị & mở bán" : "Hiển thị lên thực đơn"}
        </button>
        {weekPublished && !readOnly && (
          <>
            <button type="button" className="secondary" disabled={busy}
              onClick={() => {
                if (window.confirm("Gỡ thực đơn và các gói của tuần này khỏi website?"))
                  void act("kitchen/curation-week",
                    { weekStart: start, revision: saved.revision, entries },
                    "Đã gỡ thực đơn và các gói của tuần. Danh sách món vẫn được lưu.");
              }}>
              Gỡ đăng thực đơn
            </button>
            <button type="button" className="secondary" disabled={busy}
              onClick={() => {
                setError("");
                setNotice("");
                void (async () => {
                  try {
                    const res = (await api("kitchen/menu-notifications/send", {
                      weekStart: start,
                    })) as { message: string };
                    setNotice(res.message);
                  } catch (e) {
                    setError(errorText(e));
                  }
                })();
              }}>
              Gửi email thông báo (AI viết)
            </button>
          </>
        )}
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
              type="button"
              disabled={
                busy ||
                entries.length >= 42 ||
                !filteredRecipes.some(
                  (recipe) =>
                    !entries.some((entry) => entry.recipeId === recipe.id),
                )
              }
              onClick={chooseAll}
            >
              {search ? "Chọn hết kết quả tìm kiếm" : "Chọn hết"}
            </button>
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
              {filteredRecipes.map((r) => (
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
                      {r.reviewed_at ? "Đã duyệt" : "Cần bếp duyệt"} · phiên bản{" "}
                      {r.version}
                    </p>
                    <div className="button-row">
                      <button
                        aria-pressed={entries.some((e) => e.recipeId === r.id)}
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
          {cycle && !saved?.direct_sale && (
            <details className="curation-review">
              <summary>Mở bán từng bữa · kiểm tra thực nhập và số phần</summary>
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
            <button
              className="secondary"
              disabled={uploading}
              onClick={() => editPackage()}
            >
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
                <p>
                  {p.entries.length}/14 bữa
                  {missingMeals(p.entries).length
                    ? ` · Còn thiếu: ${missingMeals(p.entries).join(", ")}`
                    : " · Đủ bữa trưa và tối"}
                </p>
                <button
                  className="secondary"
                  disabled={uploading}
                  onClick={() => editPackage(p)}
                >
                  Chỉnh gói
                </button>
              </article>
            ))}
          </div>
          {packages.length > 0 &&
            nextTargetWeek >= currentWeek &&
            nextTargetWeek <= addDays(currentWeek, 56) && (
              <div className="button-row">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || uploading || dirty}
                  onClick={() => {
                    const targetEnd = addDays(nextTargetWeek, 6);
                    if (
                      window.confirm(
                        `Chuyển ${packages.length} gói từ tuần ${start} sang tuần tiếp theo (${nextTargetWeek} → ${targetEnd})?`,
                      )
                    ) {
                      void act(
                        "kitchen/curation-packages-copy-next",
                        { weekStart: start },
                        `Đã chuyển ${packages.length} gói sang tuần ${nextTargetWeek} → ${targetEnd}.`,
                        () => setStart(nextTargetWeek),
                      );
                    }
                  }}
                >
                  Chuyển sang tuần tiếp theo ({nextTargetWeek} →{" "}
                  {addDays(nextTargetWeek, 6)})
                </button>
              </div>
            )}
          <form
            className="curation-package-editor"
            onSubmit={(e) => {
              e.preventDefault();
              const action = (e.nativeEvent as SubmitEvent)
                .submitter as HTMLButtonElement;
              void savePackage(action?.value === "publish");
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
            <p>
              Tìm theo tên hoặc mã trong toàn bộ {weekRecipes.length} món đã lưu
              của tuần. Mỗi ô được chọn bất kỳ món nào trong danh sách này.
            </p>
            <div className="curation-package-days">
              {PACK_DAYS.map((day, d) => (
                <div key={day}>
                  <strong>{day}</strong>
                  {(["LUNCH", "DINNER"] as const).map((meal) => (
                    <WeekRecipePicker
                      key={meal}
                      label={day + " · " + (meal === "LUNCH" ? "Trưa" : "Tối")}
                      recipes={weekRecipes}
                      value={
                        items.find(
                          (entry) =>
                            entry.dayIndex === d && entry.meal === meal,
                        )?.recipeId ?? ""
                      }
                      onChange={(recipeId) => slotItem(d, meal, recipeId)}
                    />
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
            <h4>4. Ảnh riêng của gói</h4>
            <PackageImageEditor
              key={start + (editing?.id ?? "new")}
              images={packageImages}
              onChange={setPackageImages}
              busy={uploading || busy}
              onBusy={setUploading}
              onError={setError}
            />
            <h4>Ảnh {items.length} bữa trong gói</h4>
            {totals.images.length ? (
              <div className="package-dish-images">
                {[...items]
                  .sort(
                    (a, b) =>
                      a.dayIndex - b.dayIndex ||
                      (a.meal === b.meal ? 0 : a.meal === "LUNCH" ? -1 : 1),
                  )
                  .map((entry) => {
                    const recipeId = entry.recipeId;
                    const recipe = recipes.find(
                      (recipe) => recipe.id === recipeId,
                    );
                    return (
                      recipe && (
                        <figure key={`${entry.dayIndex}-${entry.meal}`}>
                          <img src={recipe.data.image} alt={recipe.name} />
                          <figcaption>
                            <strong>
                              {PACK_DAYS[entry.dayIndex]} ·{" "}
                              {entry.meal === "LUNCH" ? "Trưa" : "Tối"}
                            </strong>
                            <br />
                            {recipe.data.dishCode && (
                              <strong>{recipe.data.dishCode} · </strong>
                            )}
                            {recipe.name}
                          </figcaption>
                        </figure>
                      )
                    );
                  })}
              </div>
            ) : (
              <p>Chọn món để tự thêm ảnh món vào gói.</p>
            )}
            <div className="package-publish-status" role="status">
              <strong>{items.length}/14 bữa đã chọn</strong>
              {packageBlockers.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
            <div className="button-row">
              <button
                value="draft"
                className="secondary"
                disabled={busy || uploading || dirty}
              >
                Lưu gói nháp
              </button>
              <button
                value="publish"
                disabled={busy || uploading || packageBlockers.length > 0}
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
