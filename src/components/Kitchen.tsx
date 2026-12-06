"use client";
import Link from "next/link";
import {
  DISH_IMAGE_LIBRARY,
  DEFAULT_RECIPE_IMAGE,
  matchDishImage,
} from "@/lib/dish-images";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import type { IngredientPriceRow } from "@/lib/ingredient-prices";
import type { Recipe, Kit, Order, Ingredient, RecipePart } from "@/lib/types";
import {
  currency,
  dateLabel,
  shiftLabel,
  statusLabels,
  today,
  addDays,
  weekStart,
} from "@/lib/domain";
import {
  formatAddressLine,
  resolveWindow,
  windowLabel,
} from "@/lib/delivery-config";
import {
  DIETARY_CLASS_OPTIONS,
  UNIT_PRESETS,
  categoryOptions,
  isMassOrVolumeUnit,
} from "@/lib/ingredient-meta";
import { api, errorText, Notice, Drawer, Field, MealDetail } from "./ui";
import DailyInventory from "./DailyInventory";
import DayInventory from "./DayInventory";
import IngredientPriceFields, { emptyPriceDraft, ingredientPricesForUnit } from "./IngredientPriceFields";
import KitchenOperations from "./KitchenOperations";
import KitchenMenu from "./KitchenMenu";
import KnowledgeAdmin from "./KnowledgeAdmin";
import RecipeIngredientCosts from "./RecipeIngredientCosts";
export default function Kitchen({
  route,
  data,
}: {
  route: string;
  data: ViewData;
}) {
  const [state, setState] = useState(data);
  const dates = [
    ...new Set([
      ...state.shifts.map((s) => s.day),
      ...state.orders.flatMap((o) => o.deliveries.map((d) => d.day)),
      ...Array.from({ length: 29 }, (_, i) => addDays(today(), i)),
    ]),
  ].sort();
  const [day, setDay] = useState(
    route === "/kitchen/orders" ? "ALL" : dates.includes(today())
      ? today()
      : dates.find((d) => d >= today()) || today(),
  );
  const [shift, setShift] = useState("ALL");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editRecipe, setEditRecipe] = useState<Recipe | null>(null);
  const [editKit, setEditKit] = useState<Kit | null>(null);
  const [newIngredient, setNewIngredient] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const isIngredientDay = /^\/kitchen\/ingredients\/\d{4}-\d{2}-\d{2}$/.test(
    route,
  );
  const selectedIngredientDay = isIngredientDay
    ? route.slice("/kitchen/ingredients/".length)
    : "";
  const titles: Record<string, string> = {
    "/kitchen": "Tổng quan ca bếp",
    "/kitchen/ingredients": "Nguyên liệu & tồn kho",
    "/kitchen/recipes": "Công thức & gói có sẵn",
    "/kitchen/orders": "Đơn hàng của bếp",
    "/kitchen/prep": "Sơ chế & giao",
  };
  const deliveries = state.orders
    .flatMap((o) => o.deliveries.map((d) => ({ ...d, order: o })))
    .filter((d) => (day === "ALL" || d.day === day) && (shift === "ALL" || d.shift === shift))
    .sort((a, b) =>
      a.day.localeCompare(b.day) || resolveWindow(a.delivery_window, a.shift).startTime.localeCompare(
        resolveWindow(b.delivery_window, b.shift).startTime,
      ),
    );
  const meals = deliveries.flatMap((d) =>
    d.order.snapshot.meals.filter((m) =>
      m.deliveryId
        ? m.deliveryId === d.id
        : m.deliveryDay === d.day && m.shift === d.shift,
    ),
  );
  const shortage = (state.inventoryShortages ?? []).filter(
    (s) => day === "ALL" || s.day === day,
  );
  async function refresh() {
    setState(await api("kitchen/state"));
  }
  async function act(path: string, body: unknown, success = "") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (path !== "kitchen/state") await api(path, body);
      await refresh();
      setMessage(success);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const rows = (
    <div className="table-wrap">
      <table className="work-table">
        <thead>
          <tr>
            <th>Đơn / nguồn</th>
            <th>Khung giờ nhận</th>
            <th>Số phần / Kit</th>
            <th>Địa chỉ bàn giao</th>
            <th>Trạng thái</th>
            <th>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {deliveries.map((d) => {
            const legMeals = d.order.snapshot.meals.filter((m) =>
              m.deliveryId
                ? m.deliveryId === d.id
                : m.deliveryDay === d.day && m.shift === d.shift,
            );
            const legAddr = d.address ?? d.order.address;
            const portions = legMeals.reduce((sum, m) => sum + m.servings, 0);
            return (
              <tr key={d.id}>
                <td data-label="Đơn / nguồn">
                  <button
                    className="text-button"
                    onClick={() => setOrder(d.order)}
                  >
                    {d.order.id}
                  </button>
                  <small>
                    {d.order.source === "STANDARD"
                      ? "Gói & thực đơn"
                      : "Cá nhân hóa"}
                  </small>
                </td>
                <td data-label="Khung giờ nhận">
                  {day === "ALL" && <small>{dateLabel(d.day)}</small>}
                  {windowLabel(d.delivery_window, d.shift)}
                </td>
                <td data-label="Số phần / Kit">
                  {portions} phần ({legMeals.length} kit)
                </td>
                <td data-label="Địa chỉ bàn giao">
                  <strong>{legAddr.name}</strong> · {legAddr.phone}
                  <small>{formatAddressLine(legAddr)}</small>
                </td>
                <td data-label="Trạng thái">
                  <span className="status">{statusLabels[d.status]}</span>
                </td>
                <td data-label="Thao tác">
                  <Link href="/kitchen/prep" className="text-link">
                    Mở phiếu sơ chế
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!deliveries.length && (
        <p className="empty-row">Chưa có lượt giao cho ngày và ca này.</p>
      )}
    </div>
  );
  return (
    <div className="kitchen-shell">
      <aside className="kitchen-nav">
        <p>Bếp nội bộ</p>
        <nav aria-label="Điều hướng khu bếp">
          {[
            ["/kitchen", "Tổng quan"],
            ["/kitchen/ingredients", "Nguyên liệu"],
            ["/kitchen/recipes", "Công thức & gói"],
            ["/kitchen/orders", "Đơn hàng"],
            ["/kitchen/prep", "Sơ chế & giao"],
            ...(state.permissions?.some(permission => permission === "MENU" || permission === "MANAGE")
              ? [["/kitchen/knowledge", "Quản lý bài viết"]]
              : []),
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={
                route === href ||
                (href === "/kitchen/ingredients" && isIngredientDay)
                  ? "page"
                  : undefined
              }
            >
              {label}
            </Link>
          ))}
        </nav>
        <small>
          TP.HCM
          <br />
          Asia/Ho_Chi_Minh
          <br />
          Một bếp · Bản demo
        </small>
      </aside>
      <main id="main" className="kitchen-main" tabIndex={-1}>
        {route === "/kitchen/knowledge" ? <KnowledgeAdmin initial={data.knowledgeAdmin ?? []} /> : <>
        <h1>
          {isIngredientDay
            ? `Kho nguyên liệu ngày ${dateLabel(selectedIngredientDay)}`
            : titles[route]}
        </h1>
        {route !== "/kitchen/recipes" &&
          route !== "/kitchen/ingredients" &&
          !isIngredientDay && (
            <div className="kitchen-toolbar">
              <Field label="Ngày khả dụng / giao">
                <select value={day} onChange={(e) => setDay(e.target.value)}>
                  <option value="ALL">Tất cả ngày</option>
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {dateLabel(d)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ca giao">
                <select
                  value={shift}
                  onChange={(e) => setShift(e.target.value)}
                >
                  <option value="ALL">Tất cả ca</option>
                  <option value="LUNCH">Ca trưa</option>
                  <option value="EVENING">Ca tối</option>
                </select>
              </Field>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => act("kitchen/state", {})}
              >
                Tải lại dữ liệu
              </button>
            </div>
          )}
        {message && <Notice>{message}</Notice>}
        {error && <Notice error>{error}</Notice>}
        {route === "/kitchen" && shortage.length > 0 && (
          <Notice error>
            Thiếu nguyên liệu cho đơn đã xác nhận:{" "}
            {shortage
              .map(
                (s) =>
                  `${day === "ALL" ? `${dateLabel(s.day)} · ` : ""}${s.name} thiếu ${s.shortage} ${s.unit}`,
              )
              .join("; ")}
            . Kiểm tra và bổ sung trước khi sơ chế.
          </Notice>
        )}
        {route === "/kitchen" && (
          <>
            <div className="operations-summary">
              <p>
                <strong>{deliveries.length}</strong> lượt giao trong ca
              </p>
              <p>
                <strong>{meals.length}</strong> kit cần chuẩn bị
              </p>
              <p>
                <strong>{shortage.length}</strong> nguyên liệu cần bổ sung
              </p>
            </div>
            <div className="section-head compact">
              <h2>Công việc theo ca</h2>
              <Link className="text-link" href="/kitchen/prep">
                Xem lượt giao
              </Link>
            </div>
            {rows}
            <div className="kitchen-notes">
              <h2>Cần kiểm tra</h2>
              <ul>
                <li>
                  <Link href="/kitchen/ingredients">
                    {
                      (state.inventory ?? []).filter(
                        (r) =>
                          (day === "ALL" || r.day === day) &&
                          Number(r.planned) > 0 &&
                          !r.actual_confirmed,
                      ).length
                    }{" "}
                    nguyên liệu dự kiến cần xác nhận nhận hàng
                  </Link>
                </li>
                <li>
                  <Link href="/kitchen/recipes">
                    {
                      (state.menuMeals ?? []).filter(
                        (m) =>
                          (day === "ALL" || m.day === day) &&
                          (m.content_status !== "APPROVED" ||
                            m.sale_status !== "OPEN"),
                      ).length
                    }{" "}
                    bữa cần duyệt hoặc mở bán
                  </Link>
                </li>
                <li>
                  <Link href="/kitchen/prep">
                    {
                      (state.kitchenKits ?? []).filter(
                        (k) =>
                          (day === "ALL" || k.meal_data.deliveryDay === day) &&
                          ![
                            "PACKED",
                            "HANDED_OFF",
                            "DELIVERED",
                            "CANCELLED",
                          ].includes(k.status),
                      ).length
                    }{" "}
                    kit đang chờ kiểm tra/đóng gói
                  </Link>
                </li>
                <li>
                  <Link href="/kitchen/prep">
                    {
                      deliveries.filter(
                        (d) =>
                          !["HANDED_OFF", "DELIVERED", "CANCELLED"].includes(
                            d.status,
                          ),
                      ).length
                    }{" "}
                    lượt giao chưa bàn giao
                  </Link>
                </li>
                <li>
                  <Link href="/kitchen/orders">
                    {
                      state.orders.filter((o) => o.status === "CONFIRMED")
                        .length
                    }{" "}
                    đơn đã xác nhận đang chờ chuẩn bị
                  </Link>
                </li>
                <li>
                  <Link href="/kitchen/recipes">
                    {state.recipes.filter((r) => r.status === "DRAFT").length}{" "}
                    công thức nháp đang chờ duyệt
                  </Link>
                </li>
              </ul>
            </div>
          </>
        )}
        {route === "/kitchen/ingredients" && (
          <DailyInventory
            data={state}
            refresh={refresh}
            newIngredient={() => setNewIngredient(true)}
          />
        )}
        {isIngredientDay && (
          <DayInventory
            day={selectedIngredientDay}
            data={state}
            refresh={refresh}
            newIngredient={() => setNewIngredient(true)}
          />
        )}
        {route === "/kitchen/recipes" && (
          <KitchenMenu
            data={state}
            refresh={refresh}
            editRecipe={setEditRecipe}
            editKit={setEditKit}
            newRecipe={() =>
              setEditRecipe({
                id: "",
                name: "",
                status: "DRAFT",
                version: 1,
                data: {
                  description: "",
                  image: DEFAULT_RECIPE_IMAGE,
                  price: 70000,
                  minutes: 25,
                  tools: ["Chảo"],
                  parts: [],
                  steps: [],
                  tags: [],
                  openDays: dates,
                },
              })
            }
            newKit={() =>
              setEditKit({
                id: "",
                name: "",
                active: false,
                data: {
                  description: "",
                  image: "/images/kit-three.png",
                  recipes: [],
                  price1: 219000,
                  price2: 399000,
                  openDays: dates.slice(0, 21),
                },
              })
            }
          />
        )}
        {(route === "/kitchen/orders" || route === "/kitchen/prep") && (
          <KitchenOperations
            data={state}
            day={day}
            shift={shift}
            refresh={refresh}
            onWeekChange={(week) => {
              if (week !== "ALL" && day !== "ALL" && weekStart(day) !== week) setDay("ALL");
            }}
            orders={route === "/kitchen/orders"}
          />
        )}
        {editRecipe && (
          <Drawer
            title={
              editRecipe.id ? "Chỉnh công thức" : "Công thức mới · bản nháp"
            }
            onClose={() => setEditRecipe(null)}
          >
            <RecipeForm
              recipe={editRecipe}
              menuPublished={
                state.menus?.some(
                  (c) =>
                    c.id === editRecipe.data.menuSlot?.cycleId &&
                    c.published_days?.includes(
                      editRecipe.data.menuSlot?.day ?? "",
                    ),
                ) ?? false
              }
              ingredients={state.ingredients}
              ingredientPrices={state.ingredientPrices ?? []}
              dates={dates}
              save={async (value) => {
                const ok = await act(
                  "kitchen/recipes",
                  value,
                  "Đã lưu công thức. Nội dung mới áp dụng cho lần đặt mới.",
                );
                if (ok) setEditRecipe(null);
                return ok;
              }}
            />
          </Drawer>
        )}
        {editKit && (
          <Drawer title="Biên soạn gói có sẵn" onClose={() => setEditKit(null)}>
            <KitForm
              kit={editKit}
              recipes={[...state.recipes, ...(state.menuOffers ?? [])]}
              dates={dates}
              save={async (value) => {
                const ok = await act(
                  "kitchen/kits",
                  value,
                  "Đã lưu gói. Khách tải lại sẽ thấy cập nhật.",
                );
                if (ok) setEditKit(null);
                return ok;
              }}
            />
          </Drawer>
        )}
        {newIngredient && (
          <Drawer
            title="Thêm nguyên liệu"
            onClose={() => setNewIngredient(false)}
          >
            <IngredientForm
              ingredients={state.ingredients}
              save={async (value) => {
                const ok = await act(
                  "kitchen/ingredients",
                  value,
                  "Đã thêm nguyên liệu, lượng mở bán khởi tạo bằng 0.",
                );
                if (ok) setNewIngredient(false);
                return ok;
              }}
            />
          </Drawer>
        )}
        {order && (
          <Drawer title={`Đơn ${order.id}`} onClose={() => setOrder(null)}>
            <p>
              {order.address.name} · {order.address.phone}
              <br />
              {order.address.address}, {order.address.district}
            </p>
            <p>
              {order.source === "STANDARD" ? "Gói có sẵn" : "Cá nhân hóa"} ·{" "}
              {currency(order.total)} · thanh toán mô phỏng
            </p>
            {order.snapshot.meals.map((m) => (
              <details key={m.id}>
                <summary>
                  {dateLabel(m.deliveryDay)} · {shiftLabel(m.shift)} · {m.name}{" "}
                  · {m.servings} phần
                </summary>
                <MealDetail meal={m} />
              </details>
            ))}
          </Drawer>
        )}
        </>}
      </main>
    </div>
  );
}
function RecipeForm({
  recipe,
  ingredients,
  ingredientPrices,
  dates,
  save,
}: {
  menuPublished?: boolean;
  recipe: Recipe;
  ingredients: Ingredient[];
  ingredientPrices: IngredientPriceRow[];
  dates: string[];
  save: (value: unknown) => Promise<boolean>;
}) {
  const [r, setR] = useState(structuredClone(recipe));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState({
    quantities: false,
    instructions: false,
  });
  const [showAllIngredients, setShowAllIngredients] = useState(false);
  const [partCategory, setPartCategory] = useState("ALL");
  const [partSearch, setPartSearch] = useState("");
  const recipeCategories = [
    ...new Set(ingredients.map((i) => i.category ?? "Chưa phân nhóm")),
  ].sort((a, b) => a.localeCompare(b, "vi"));
  const update = (value: Partial<Recipe["data"]>) => {
    setReview({ quantities: false, instructions: false });
    setR({ ...r, data: { ...r.data, ...value } });
  };
  const partUpdate = (id: string, values: Partial<RecipePart>) =>
    update({
      parts: r.data.parts.map((p) =>
        p.ingredientId === id ? { ...p, ...values } : p,
      ),
    });
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const action = (e.nativeEvent as SubmitEvent)
          .submitter as HTMLButtonElement | null;
        const status = action?.value || "DRAFT";
        const ok = await save({ ...r, status, review, id: r.id || undefined });
        if (!ok)
          setError(
            "Chưa lưu được. Kiểm tra định lượng, giới hạn, bước cân và các trường bắt buộc.",
          );
        setBusy(false);
      }}
    >
      <nav className="recipe-editor-nav" aria-label="Phần công thức">
        {[
          ["recipe-portions", "Định lượng"],
          ["recipe-instructions", "Hướng dẫn"],
          ["recipe-approval", "Duyệt món"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="secondary"
            onClick={() =>
              document.getElementById(id)?.scrollIntoView({ block: "start" })
            }
          >
            {label}
          </button>
        ))}
      </nav>
      {r.data.source && (
        <section className="recipe-review">
          <h3>Nguồn công thức</h3>
          <p>
            <a href={r.data.source.url} target="_blank" rel="noreferrer">
              {r.data.source.provider} · xem công thức gốc
            </a>
          </p>
          <p className="small">
            Bản gốc cho {r.data.source.servings} người. Định lượng dưới đây cho
            một phần, đã làm tròn theo bước cân. Bếp cần kiểm tra lại trước khi
            duyệt.
          </p>
          <details>
            <summary>Nguyên liệu gốc & lượng đã quy đổi</summary>
            <ul>
              {r.data.source.ingredients.map((line, index) => (
                <li key={index}>
                  {line.text} → {line.batchQuantity} {line.unit} cho{" "}
                  {r.data.source!.servings} người
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <Field label="Tên món">
        <input
          required
          value={r.name}
          onChange={(e) => setR({ ...r, name: e.target.value })}
          onBlur={() => {
            const matched = matchDishImage({
              code: r.data.dishCode,
              name: r.name,
            });
            if (matched && r.data.image === DEFAULT_RECIPE_IMAGE)
              update({
                image: matched.image,
                dishCode: r.data.dishCode || matched.code,
              });
          }}
        />
      </Field>
      <Field label="Mô tả">
        <textarea
          value={r.data.description}
          onChange={(e) => update({ description: e.target.value })}
        />
      </Field>
      <div className="form-grid">
        <Field label="Giá mỗi phần (VND)">
          <input
            type="number"
            required
            min={10000}
            value={r.data.price}
            onChange={(e) => update({ price: Number(e.target.value) })}
          />
        </Field>
        <Field
          label="Tổng thời gian khách chuẩn bị + nấu (phút)"
          hint="Gồm sơ chế khách còn phải làm và nấu hoàn thiện tại nhà. Nếu kit có nước dùng/thành phần bếp làm sẵn, kiểm tra lại tổng thời gian và hướng dẫn tương ứng."
        >
          <input
            type="number"
            required
            min={5}
            value={r.data.minutes}
            onChange={(e) => update({ minutes: Number(e.target.value) })}
          />
        </Field>
      </div>
      <Field label="Độ khó đã duyệt">
        <select
          value={r.data.difficulty || "MEDIUM"}
          onChange={(e) =>
            update({
              difficulty: e.target.value as "EASY" | "MEDIUM" | "ADVANCED",
            })
          }
        >
          <option value="EASY">Dễ · phù hợp người mới</option>
          <option value="MEDIUM">Vừa</option>
          <option value="ADVANCED">Cần kinh nghiệm</option>
        </select>
      </Field>
      <Field label="Mã món · khớp với thư viện ảnh">
        <input
          maxLength={20}
          placeholder="Ví dụ: M01"
          value={r.data.dishCode ?? ""}
          onChange={(e) => {
            const code = e.target.value.toUpperCase();
            const matched = matchDishImage({ code });
            update({
              dishCode: code,
              ...(matched ? { image: matched.image } : {}),
            });
          }}
        />
      </Field>
      <Field label="Ảnh món ăn">
        <select
          value={r.data.image}
          onChange={(e) => update({ image: e.target.value })}
        >
          <option value={DEFAULT_RECIPE_IMAGE}>Chưa gắn ảnh</option>
          {!DISH_IMAGE_LIBRARY.some((i) => i.image === r.data.image) &&
            r.data.image !== DEFAULT_RECIPE_IMAGE && (
              <option value={r.data.image}>Ảnh đang dùng</option>
            )}
          {DISH_IMAGE_LIBRARY.map((i) => (
            <option key={i.code} value={i.image}>
              {i.code} · {i.name}
            </option>
          ))}
        </select>
      </Field>
      <button
        type="button"
        className="secondary"
        disabled={
          !matchDishImage({ code: r.data.dishCode, name: r.name, id: r.id })
        }
        onClick={() => {
          const matched = matchDishImage({
            code: r.data.dishCode,
            name: r.name,
            id: r.id,
          });
          if (matched)
            update({
              image: matched.image,
              dishCode: r.data.dishCode || matched.code,
            });
        }}
      >
        Gắn ảnh theo mã / tên món
      </button>
      <img
        className="recipe-image-preview"
        src={r.data.image}
        alt={r.name || "Xem trước ảnh món"}
      />
      <h3 id="recipe-portions">Định lượng mỗi phần</h3>
      <p className="small">
        Bật nguyên liệu cần dùng. Lượng chuẩn nằm giữa giới hạn min/max và theo
        bước cân. Gói gia vị cố định nên đặt min = chuẩn = max.
      </p>
      <div className="button-row">
        <button
          type="button"
          className="secondary"
          aria-expanded={showAllIngredients}
          onClick={() => setShowAllIngredients(!showAllIngredients)}
        >
          {showAllIngredients
            ? "Chỉ hiện nguyên liệu đã chọn"
            : "Thêm / bỏ nguyên liệu"}
        </button>
        {showAllIngredients && (
          <>
            <input
              aria-label="Tìm tên nguyên liệu"
              placeholder="Tìm nhanh (gà, nấm, hành…)"
              value={partSearch}
              onChange={(e) => setPartSearch(e.target.value)}
            />
            <select
              aria-label="Lọc nguyên liệu theo nhóm"
              value={partCategory}
              onChange={(e) => setPartCategory(e.target.value)}
            >
              <option value="ALL">Tất cả nhóm ({ingredients.length})</option>
              {recipeCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {ingredients
        .filter((i) => {
          const picked = r.data.parts.some((p) => p.ingredientId === i.id);
          if (picked) return true;
          if (!showAllIngredients) return false;
          const matchCat =
            partCategory === "ALL" ||
            (i.category ?? "Chưa phân nhóm") === partCategory;
          const matchSearch =
            !partSearch.trim() ||
            i.name
              .toLocaleLowerCase("vi")
              .includes(partSearch.toLocaleLowerCase("vi"));
          return matchCat && matchSearch;
        })
        .map((i) => {
          const p = r.data.parts.find((p) => p.ingredientId === i.id);
          const dietaryLabel =
            DIETARY_CLASS_OPTIONS.find(([k]) => k === i.dietary_class)?.[1] ??
            "Chưa xác định";
          return (
            <div className="recipe-part" key={i.id}>
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={!!p}
                  onChange={(e) =>
                    update({
                      parts: e.target.checked
                        ? [
                            ...r.data.parts,
                            {
                              ingredientId: i.id,
                              quantity: i.step,
                              min: i.step,
                              max: i.step,
                              prep: "Chia sẵn",
                            },
                          ]
                        : r.data.parts.filter((p) => p.ingredientId !== i.id),
                    })
                  }
                />
                <span>
                  {i.name} ({i.unit}, bước {i.step}){" "}
                  <small className="text-muted">
                    · {i.category ?? "Chưa phân nhóm"} · {dietaryLabel}
                    {i.data_status === "KNOWN"
                      ? ` · ${Number(i.kcal_100).toLocaleString("vi-VN")} kcal/100 ${i.unit === "ml" || i.pack_unit === "ml" ? "ml" : "g"}`
                      : " · chờ Kcal"}
                  </small>
                </span>
              </label>
              {p && (
                <>
                  <div className="form-grid three">
                    {[
                      ["quantity", "Lượng chuẩn"],
                      ["min", "Tối thiểu"],
                      ["max", "Tối đa"],
                    ].map(([key, label]) => (
                      <Field key={key} label={`${label} · ${i.name}`}>
                        <input
                          type="number"
                          required
                          step={i.step}
                          min={i.step}
                          value={p[key as "quantity" | "min" | "max"]}
                          onChange={(e) =>
                            partUpdate(i.id, { [key]: Number(e.target.value) })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                  <Field label={`Sơ chế · ${i.name}`}>
                    <input
                      required
                      value={p.prep}
                      onChange={(e) =>
                        partUpdate(i.id, { prep: e.target.value })
                      }
                    />
                  </Field>
                  <Field label={`Ký hiệu gói gia vị · ${i.name} (tùy chọn)`}>
                    <input
                      value={p.packet || ""}
                      maxLength={10}
                      onChange={(e) =>
                        partUpdate(i.id, {
                          packet: e.target.value || undefined,
                        })
                      }
                    />
                  </Field>
                </>
              )}
            </div>
          );
        })}
      <RecipeIngredientCosts data={r.data} ingredients={ingredients} prices={ingredientPrices} />
      <Field label="Dụng cụ, phân cách bằng dấu phẩy">
        <input
          value={r.data.tools.join(", ")}
          onChange={(e) =>
            update({ tools: e.target.value.split(",").map((x) => x.trim()) })
          }
        />
      </Field>
      <Field label="Nhãn khẩu vị, phân cách bằng dấu phẩy">
        <input
          value={r.data.tags.join(", ")}
          onChange={(e) =>
            update({
              tags: e.target.value
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            })
          }
        />
      </Field>
      <div id="recipe-instructions">
        <Field
          label="Hướng dẫn nấu · mỗi dòng một bước"
          hint="Công thức duyệt cần ít nhất 3 bước. Ghi rõ cách dùng từng gói gia vị."
        >
          <textarea
            rows={7}
            value={r.data.steps.join("\n")}
            onChange={(e) => update({ steps: e.target.value.split("\n") })}
          />
        </Field>
      </div>
      {r.data.menuSlot ? (
        <p className="small">
          Lịch đã xếp: {dateLabel(r.data.menuSlot.day)} ·{" "}
          {r.data.menuSlot.meal === "LUNCH" ? "Bữa trưa" : "Bữa tối"}. Lịch này
          thuộc thực đơn tuần đang duyệt.
        </p>
      ) : (
        <DateChoices
          dates={dates}
          selected={r.data.openDays}
          onChange={(openDays) => update({ openDays })}
        />
      )}
      <section className="recipe-review" id="recipe-approval">
        <h3>Nhân viên bếp duyệt lại</h3>
        <p className="small">
          Kiểm tra hoặc nấu thử công thức trước khi xác nhận. Chỉnh nguyên liệu
          hoặc hướng dẫn sẽ yêu cầu duyệt lại.
        </p>
        <label className="check-line">
          <input
            type="checkbox"
            checked={review.quantities}
            onChange={(e) =>
              setReview({ ...review, quantities: e.target.checked })
            }
          />
          Tôi đã kiểm tra định lượng, nguyên liệu và dị ứng.
        </label>
        <label className="check-line">
          <input
            type="checkbox"
            checked={review.instructions}
            onChange={(e) =>
              setReview({ ...review, instructions: e.target.checked })
            }
          />
          Tôi đã kiểm tra hướng dẫn, dụng cụ và tổng thời gian khách chuẩn bị +
          nấu tại nhà.
        </label>
      </section>
      {error && <Notice error>{error}</Notice>}
      <div className="recipe-save-actions">
        <button className="secondary" value="PENDING" disabled={busy}>
          Gửi chờ duyệt
        </button>
        {r.id && (
          <button className="secondary" value="RETIRED" disabled={busy}>
            Ngừng dùng công thức
          </button>
        )}
        <button className="secondary" value="DRAFT" disabled={busy}>
          Lưu bản nháp
        </button>
        <button
          value="APPROVED"
          disabled={busy || !review.quantities || !review.instructions}
        >
          {busy ? "Đang lưu…" : "Duyệt công thức"}
        </button>
      </div>
    </form>
  );
}
function DateChoices({
  dates,
  selected,
  onChange,
}: {
  dates: string[];
  selected: string[];
  onChange: (days: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>Ngày mở bán</legend>
      <div className="date-choices">
        {dates.map((d) => (
          <label className="check-line" key={d}>
            <input
              type="checkbox"
              checked={selected.includes(d)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, d]
                    : selected.filter((x) => x !== d),
                )
              }
            />
            {dateLabel(d)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function KitForm({
  kit,
  recipes,
  dates,
  save,
}: {
  kit: Kit;
  recipes: Recipe[];
  dates: string[];
  save: (value: unknown) => Promise<boolean>;
}) {
  const [k, setK] = useState(structuredClone(kit));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const update = (value: Partial<Kit["data"]>) =>
    setK({ ...k, data: { ...k.data, ...value } });
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        if (!(await save({ ...k, id: k.id || undefined })))
          setError(
            "Chưa lưu được gói. Kiểm tra công thức đã duyệt, ngày mở bán và giá.",
          );
        setBusy(false);
      }}
    >
      <Field label="Tên gói">
        <input
          required
          value={k.name}
          onChange={(e) => setK({ ...k, name: e.target.value })}
        />
      </Field>
      <Field label="Mô tả">
        <textarea
          value={k.data.description}
          onChange={(e) => update({ description: e.target.value })}
        />
      </Field>
      <div className="form-grid">
        <Field label="Giá gói 1 phần (VND)">
          <input
            type="number"
            min={1}
            value={k.data.price1}
            onChange={(e) => update({ price1: Number(e.target.value) })}
          />
        </Field>
        <Field label="Giá gói 2 phần (VND)">
          <input
            type="number"
            min={1}
            value={k.data.price2}
            onChange={(e) => update({ price2: Number(e.target.value) })}
          />
        </Field>
      </div>
      <Field label="Ảnh bộ kit">
        <select
          value={k.data.image}
          onChange={(e) => update({ image: e.target.value })}
        >
          <option value="/images/kit-three.png">Gói ba bữa</option>
          <option value="/images/kit-five.png">Gói năm bữa</option>
        </select>
      </Field>
      <h3>Lịch món theo ngày</h3>
      {k.data.recipes.map((id, i) => (
        <Field
          key={i}
          label={
            k.data.schedule
              ? `${k.data.schedule[i].meal === "LUNCH" ? "Trưa" : "Tối"} ngày ${k.data.schedule[i].dayOffset + 1}`
              : `Bữa tối ngày ${i + 1}`
          }
        >
          <select
            value={id}
            onChange={(e) =>
              update({
                recipes: k.data.recipes.map((v, j) =>
                  i === j ? e.target.value : v,
                ),
              })
            }
          >
            {recipes
              .filter((r) => r.status !== "DRAFT")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
        </Field>
      ))}
      <div className="button-row">
        <button
          type="button"
          className="secondary"
          disabled={k.data.recipes.length >= 14 || !!k.data.schedule}
          onClick={() =>
            update({
              recipes: [
                ...k.data.recipes,
                recipes.find((r) => r.status !== "DRAFT")?.id || "",
              ],
            })
          }
        >
          Thêm bữa
        </button>
        <button
          type="button"
          className="text-button"
          disabled={!k.data.recipes.length || !!k.data.schedule}
          onClick={() => update({ recipes: k.data.recipes.slice(0, -1) })}
        >
          Bỏ bữa cuối
        </button>
      </div>
      <DateChoices
        dates={dates}
        selected={k.data.openDays}
        onChange={(openDays) => update({ openDays })}
      />
      <label className="check-line">
        <input
          type="checkbox"
          checked={k.active}
          onChange={(e) => setK({ ...k, active: e.target.checked })}
        />
        Mở bán gói
      </label>
      {error && <Notice error>{error}</Notice>}
      <button className="full" disabled={busy}>
        {busy ? "Đang lưu…" : "Lưu gói"}
      </button>
    </form>
  );
}
function IngredientForm({
  ingredients,
  save,
}: {
  ingredients: Ingredient[];
  save: (value: unknown) => Promise<boolean>;
}) {
  const [prices, setPrices] = useState(emptyPriceDraft);
  const [v, setV] = useState({
    id: "",
    name: "",
    category: "Rau",
    unit: "g",
    kcal: 0,
    step: 5,
    weightBasis: "UNCONFIRMED" as "RAW" | "PREPPED" | "UNCONFIRMED",
    allergens: "",
    constituents: "",
    source: "Dữ liệu do bếp nhập",
    dataStatus: "UNKNOWN",
    dietaryClass: "UNKNOWN",
    inventoryMode: "DAILY",
    packSize: 25,
    packUnit: "g" as "g" | "ml",
  });
  const [customUnitMode, setCustomUnitMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const categories = categoryOptions(ingredients);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const ok = await save({
          ...v,
          prices: ingredientPricesForUnit(prices, v.unit),
          allergens: v.allergens
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          constituents: v.constituents
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        });
        if (!ok)
          setError(
            "Chưa lưu được nguyên liệu. Kiểm tra mã duy nhất và dữ liệu đã nhập.",
          );
        setBusy(false);
      }}
    >
      <Field
        label="Mã nguyên liệu"
        hint="Chữ thường không dấu, số và dấu gạch ngang."
      >
        <input
          required
          pattern="[a-z0-9-]{2,40}"
          value={v.id}
          onChange={(e) => setV({ ...v, id: e.target.value })}
        />
      </Field>
      <Field label="Tên nguyên liệu">
        <input
          required
          value={v.name}
          onChange={(e) => setV({ ...v, name: e.target.value })}
        />
      </Field>
      <Field
        label="Nhóm nguyên liệu"
        hint="Chọn từ danh sách gợi ý hoặc gõ nhóm mới tùy ý."
      >
        <input
          list="new-ingredient-categories"
          required
          value={v.category}
          onChange={(e) => setV({ ...v, category: e.target.value })}
        />
        <datalist id="new-ingredient-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label="Cách lưu kho">
        <select
          value={v.inventoryMode}
          onChange={(e) => setV({ ...v, inventoryMode: e.target.value })}
        >
          <option value="DAILY">Dùng đúng ngày · thực phẩm tươi</option>
          <option value="PANTRY">Dùng dần · gia vị, hàng khô</option>
        </select>
      </Field>
      <div className="form-grid">
        <Field label="Đơn vị chuẩn">
          <select
            value={customUnitMode ? "__custom__" : v.unit}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "__custom__") {
                setCustomUnitMode(true);
                setV({ ...v, unit: "", step: 1 });
              } else {
                setCustomUnitMode(false);
                setV({
                  ...v,
                  unit: val,
                  step: isMassOrVolumeUnit(val) ? 5 : 1,
                });
              }
            }}
          >
            {UNIT_PRESETS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
            <option value="__custom__">Đơn vị khác (tự nhập)…</option>
          </select>
        </Field>
        {customUnitMode && (
          <Field label="Tên đơn vị tự nhập" hint="VD: khay, vỉ, nhánh, lát">
            <input
              required
              maxLength={20}
              value={v.unit}
              onChange={(e) => setV({ ...v, unit: e.target.value })}
            />
          </Field>
        )}
        <Field
          label={`Kcal trên 100 ${!isMassOrVolumeUnit(v.unit) ? v.packUnit : v.unit}`}
        >
          <input
            type="number"
            min={0}
            value={v.kcal}
            onChange={(e) => setV({ ...v, kcal: Number(e.target.value) })}
          />
        </Field>
      </div>
      {!isMassOrVolumeUnit(v.unit) && (
        <div className="form-grid">
          <Field label={`Khối lượng / thể tích một ${v.unit || "đơn vị"}`}>
            <input
              type="number"
              min="0.001"
              step="0.001"
              required
              value={v.packSize}
              onChange={(e) => setV({ ...v, packSize: Number(e.target.value) })}
            />
          </Field>
          <Field label="Đơn vị quy đổi">
            <select
              value={v.packUnit}
              onChange={(e) =>
                setV({ ...v, packUnit: e.target.value as "g" | "ml" })
              }
            >
              <option>g</option>
              <option>ml</option>
            </select>
          </Field>
        </div>
      )}
      <IngredientPriceFields unit={v.unit} value={prices} onChange={setPrices} disabled={busy} required />
      <div className="form-grid">
        <Field label="Bước cân / chia">
          <input
            type="number"
            min="0.001"
            step="0.001"
            value={v.step}
            onChange={(e) => setV({ ...v, step: Number(e.target.value) })}
          />
        </Field>
        <Field label="Cách cân">
          <select
            value={v.weightBasis}
            onChange={(e) =>
              setV({
                ...v,
                weightBasis: e.target.value as typeof v.weightBasis,
              })
            }
          >
            <option value="UNCONFIRMED">Chưa xác nhận</option>
            <option value="RAW">Trước sơ chế</option>
            <option value="PREPPED">Sau sơ chế</option>
          </select>
        </Field>
      </div>
      <Field label="Nhóm thành phần cần tránh, phân cách dấu phẩy">
        <input
          value={v.allergens}
          onChange={(e) => setV({ ...v, allergens: e.target.value })}
        />
      </Field>
      <Field label="Thành phần bên trong sốt / gia vị, phân cách dấu phẩy">
        <input
          value={v.constituents}
          onChange={(e) => setV({ ...v, constituents: e.target.value })}
        />
      </Field>
      <Field
        label="Nguồn gốc đã kiểm tra"
        hint="Dùng để lọc chay/thuần chay và ăn cá. Chưa xác định sẽ bị loại khỏi các chế độ này."
      >
        <select
          value={v.dietaryClass}
          onChange={(e) => setV({ ...v, dietaryClass: e.target.value })}
        >
          {DIETARY_CLASS_OPTIONS.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Nguồn dinh dưỡng">
        <input
          required
          value={v.source}
          onChange={(e) => setV({ ...v, source: e.target.value })}
        />
      </Field>
      <Field label="Tình trạng dữ liệu">
        <select
          value={v.dataStatus}
          onChange={(e) => setV({ ...v, dataStatus: e.target.value })}
        >
          <option value="UNKNOWN">Chưa xác định · không dùng cho gợi ý</option>
          <option value="KNOWN">Đã xác định</option>
        </select>
      </Field>
      {error && <Notice error>{error}</Notice>}
      <button className="full" disabled={busy}>
        Lưu nguyên liệu
      </button>
    </form>
  );
}
