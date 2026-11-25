"use client";
import Link from "next/link";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import type { Recipe, Kit, Order, Ingredient, RecipePart } from "@/lib/types";
import {
  currency,
  dateLabel,
  shiftLabel,
  statusLabels,
  demands,
  today,
  addDays,
} from "@/lib/domain";
import { api, errorText, Notice, Drawer, Field, MealDetail } from "./ui";
import DailyInventory from "./DailyInventory";
import KitchenMenu from "./KitchenMenu";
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
      ...Array.from({ length: 29 }, (_, i) => addDays(today(), i)),
    ]),
  ].sort();
  const [day, setDay] = useState(
    dates.includes(today())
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
  const titles: Record<string, string> = {
    "/kitchen": "Tổng quan ca bếp",
    "/kitchen/ingredients": "Nguyên liệu & tồn kho",
    "/kitchen/recipes": "Công thức & gói có sẵn",
    "/kitchen/orders": "Đơn hàng của bếp",
    "/kitchen/prep": "Sơ chế & cân chia",
  };
  const deliveries = state.orders
    .flatMap((o) => o.deliveries.map((d) => ({ ...d, order: o })))
    .filter((d) => d.day === day && (shift === "ALL" || d.shift === shift));
  const meals = deliveries.flatMap((d) =>
    d.order.snapshot.meals.filter(
      (m) => m.deliveryDay === d.day && m.shift === d.shift,
    ),
  );
  const shortage = (state.inventory ?? [])
    .filter(
      (s) =>
        s.day === day &&
        Number(s.received) - Number(s.consumed) <
          (state.inventoryAllocations ?? [])
            .filter((a) => a.day === day && a.ingredient_id === s.ingredient_id)
            .reduce((sum, a) => sum + Number(a.quantity), 0),
    )
    .map((s) => ({
      ...s,
      expected: s.planned,
      actual: String(Number(s.received) - Number(s.consumed)),
      reserved: String(
        (state.inventoryAllocations ?? [])
          .filter((a) => a.day === day && a.ingredient_id === s.ingredient_id)
          .reduce((sum, a) => sum + Number(a.quantity), 0),
      ),
    }));
  async function refresh() {
    setState(await api("kitchen/state"));
  }
  async function act(path: string, body: unknown, success: string) {
    setBusy(true);
    setError("");
    try {
      await api(path, body);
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
      <table>
        <thead>
          <tr>
            <th>Đơn / nguồn</th>
            <th>Ca giao</th>
            <th>Kit</th>
            <th>Trạng thái</th>
            <th>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {deliveries.map((d) => (
            <tr key={d.id}>
              <td>
                <button
                  className="text-button"
                  onClick={() => setOrder(d.order)}
                >
                  {d.order.id}
                </button>
                <small>
                  {d.order.source === "STANDARD" ? "Gói có sẵn" : "Cá nhân hóa"}
                </small>
              </td>
              <td>{shiftLabel(d.shift)}</td>
              <td className="num">
                {
                  d.order.snapshot.meals.filter(
                    (m) => m.deliveryDay === d.day && m.shift === d.shift,
                  ).length
                }
              </td>
              <td>
                <span className="status">{statusLabels[d.status]}</span>
              </td>
              <td>
                <Link href="/kitchen/prep" className="text-link">
                  Mở phiếu sơ chế
                </Link>
              </td>
            </tr>
          ))}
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
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={route === href ? "page" : undefined}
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
        <h1>{titles[route]}</h1>
        {route !== "/kitchen/recipes" && route !== "/kitchen/ingredients" && (
          <div className="kitchen-toolbar">
            <Field label="Ngày khả dụng / giao">
              <select value={day} onChange={(e) => setDay(e.target.value)}>
                {dates.map((d) => (
                  <option key={d} value={d}>
                    {dateLabel(d)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Ca giao">
              <select value={shift} onChange={(e) => setShift(e.target.value)}>
                <option value="ALL">Tất cả ca</option>
                <option value="LUNCH">10:00–12:00</option>
                <option value="EVENING">16:00–18:00</option>
              </select>
            </Field>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => act("kitchen/state", {}, "Đã tải dữ liệu mới.")}
            >
              Tải lại dữ liệu
            </button>
          </div>
        )}
        {message && <Notice>{message}</Notice>}
        {error && <Notice error>{error}</Notice>}
        {shortage.length > 0 && (
          <Notice error>
            Thiếu nguyên liệu cho đơn đã xác nhận:{" "}
            {shortage
              .map(
                (s) =>
                  `${s.name} thiếu ${Number(s.reserved) - Number(s.actual ?? s.expected)} ${s.unit}`,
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
                Xem tổng nguyên liệu
              </Link>
            </div>
            {rows}
            <div className="kitchen-notes">
              <h2>Cần kiểm tra</h2>
              <ul>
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
                <li>
                  <Link href="/kitchen/ingredients">
                    Đối chiếu lượng thực tế với lượng đã dành trước mỗi ca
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
                  image: "/images/kit-open.png",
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
        {route === "/kitchen/orders" && (
          <>
            <p className="small">
              Cùng bảng vận hành cho gói chuẩn và cá nhân hóa. Bấm mã đơn để xem
              kit và người nhận.
            </p>
            <div className="button-row">
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  act(
                    "kitchen/archive-demo-orders",
                    {},
                    "Đã dọn đơn demo/kiểm thử khỏi vận hành bếp và hoàn lại lượng kho đã dành. Đơn khách khác được giữ lại.",
                  )
                }
              >
                Dọn đơn demo / kiểm thử
              </button>
            </div>
            {rows}
            {!state.orders.length && (
              <div className="kitchen-empty">
                <h2>Chưa có đơn cần chuẩn bị</h2>
                <p>
                  Đơn khách xác nhận sẽ xuất hiện tại đây theo ngày và ca giao.
                </p>
              </div>
            )}
            <h2>Tất cả đơn đã nhận</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã đơn</th>
                    <th>Nguồn</th>
                    <th>Kit</th>
                    <th>Tổng</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {state.orders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <button
                          className="text-button"
                          onClick={() => setOrder(o)}
                        >
                          {o.id}
                        </button>
                      </td>
                      <td>
                        {o.source === "STANDARD" ? "Gói có sẵn" : "Cá nhân hóa"}
                      </td>
                      <td>{o.snapshot.meals.length}</td>
                      <td>{currency(o.total)}</td>
                      <td>{statusLabels[o.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {route === "/kitchen/prep" && (
          <>
            <div className="section-head compact">
              <div>
                <h2>Tổng lượng cần chuẩn bị</h2>
                <p className="small">
                  Tổng hợp từ ảnh chụp kit của đơn đã xác nhận, theo ngày và ca
                  đang chọn.
                </p>
              </div>
              <button
                className="secondary no-print"
                onClick={() => window.print()}
              >
                In phiếu ca
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nguyên liệu</th>
                    <th>Tổng phải cân</th>
                    <th>Dùng cho</th>
                  </tr>
                </thead>
                <tbody>
                  {demands(meals).map((d) => {
                    const p = meals
                      .flatMap((m) => m.parts)
                      .find((p) => p.id === d.ingredientId)!;
                    return (
                      <tr key={`${d.day}-${d.ingredientId}`}>
                        <td>{p.name}</td>
                        <td className="num">
                          <strong>
                            {d.quantity} {p.unit}
                          </strong>
                        </td>
                        <td>{d.names.join(", ")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!meals.length && (
                <p className="empty-row">Chưa có kit trong ca này.</p>
              )}
            </div>
            <h2>Phiếu cân chia từng kit</h2>
            <Notice>
              Giao nhận mô phỏng. Cập nhật “Đã giao” tại đây để khách xem trạng
              thái sau khi tải lại.
            </Notice>
            {deliveries.map((d) => (
              <section className="prep-ticket" key={d.id}>
                <div className="section-head compact">
                  <div>
                    <h3>
                      {d.order.id} · {shiftLabel(d.shift)}
                    </h3>
                    <span className="small">
                      {d.order.source === "STANDARD"
                        ? "Gói có sẵn"
                        : "Cá nhân hóa"}{" "}
                      · {statusLabels[d.status]}
                    </span>
                  </div>
                  {d.status !== "DELIVERED" && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const states = [
                          "CONFIRMED",
                          "PREPARING",
                          "PACKED",
                          "HANDED_OFF",
                          "DELIVERED",
                        ];
                        const next = states[states.indexOf(d.status) + 1];
                        act(
                          "kitchen/delivery-status",
                          { deliveryId: d.id, status: next },
                          `Đã cập nhật ${statusLabels[next].toLowerCase()}.`,
                        );
                      }}
                    >
                      {
                        statusLabels[
                          [
                            "CONFIRMED",
                            "PREPARING",
                            "PACKED",
                            "HANDED_OFF",
                            "DELIVERED",
                          ][
                            [
                              "CONFIRMED",
                              "PREPARING",
                              "PACKED",
                              "HANDED_OFF",
                              "DELIVERED",
                            ].indexOf(d.status) + 1
                          ]
                        ]
                      }
                      {d.status === "HANDED_OFF" ? " · mô phỏng" : ""}
                    </button>
                  )}
                </div>
                {d.order.snapshot.meals
                  .filter((m) => m.deliveryDay === d.day && m.shift === d.shift)
                  .map((m, i) => (
                    <div className="prep-kit" key={m.id}>
                      <h3>
                        {m.name} · {m.servings} phần
                      </h3>
                      <p className="small">
                        Mã kit {d.order.id}-{i + 1} · {m.totalWeight} g cả kit ·
                        hướng dẫn v{m.version}
                      </p>
                      <div className="prep-checks">
                        {m.parts.map((p) => (
                          <label className="check-line" key={p.id}>
                            <input type="checkbox" />
                            <span>
                              {p.name}
                              {p.packet ? ` · gói ${p.packet}` : ""}:{" "}
                              <strong>
                                {p.quantity} {p.unit}
                              </strong>
                              <small>{p.prep}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                      <p className="small">
                        Đóng riêng từng thành phần, bịt kín gói gia vị A/B theo
                        công thức. Đối chiếu mã kit, số phần và hướng dẫn trước
                        khi bàn giao. Checklist dùng kiểm đếm tại ca; trạng thái
                        lượt giao được lưu trên server.
                      </p>
                    </div>
                  ))}
              </section>
            ))}
          </>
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
              recipes={state.recipes}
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
      </main>
    </div>
  );
}
function RecipeForm({
  menuPublished = false,
  recipe,
  ingredients,
  dates,
  save,
}: {
  menuPublished?: boolean;
  recipe: Recipe;
  ingredients: Ingredient[];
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
      <Field label="Ảnh minh họa">
        <select
          value={r.data.image}
          onChange={(e) => update({ image: e.target.value })}
        >
          {[
            ["kit-open", "Bộ nguyên liệu"],
            ["bo-nam", "Cơm bò xào nấm"],
            ["ga-gung", "Gà kho gừng"],
            ["ca-chua", "Cá sốt cà chua"],
            ["bun-bo", "Bún bò Huế"],
            ["dau-hu", "Đậu hũ om nấm"],
            ["tom", "Tôm xào rau củ"],
          ].map(([id, label]) => (
            <option key={id} value={`/images/${id}.png`}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <h3 id="recipe-portions">Định lượng mỗi phần</h3>
      <p className="small">
        Bật nguyên liệu cần dùng. Lượng chuẩn nằm giữa giới hạn min/max và theo
        bước cân. Gói gia vị cố định nên đặt min = chuẩn = max.
      </p>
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
      {ingredients
        .filter(
          (i) =>
            showAllIngredients ||
            r.data.parts.some((p) => p.ingredientId === i.id),
        )
        .map((i) => {
          const p = r.data.parts.find((p) => p.ingredientId === i.id);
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
                {i.name} ({i.unit}, bước {i.step})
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
        <button className="secondary" value="DRAFT" disabled={busy}>
          Lưu bản nháp
        </button>
        <button
          value="APPROVED"
          disabled={busy || !review.quantities || !review.instructions}
        >
          {busy ? "Đang lưu…" : "Duyệt công thức"}
        </button>
        {(!r.data.menuSlot || menuPublished) && (
          <button
            className="secondary"
            value="SELLING"
            disabled={busy || !review.quantities || !review.instructions}
          >
            Duyệt và mở bán
          </button>
        )}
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
  save,
}: {
  save: (value: unknown) => Promise<boolean>;
}) {
  const [v, setV] = useState({
    id: "",
    name: "",
    unit: "g",
    kcal: 0,
    step: 5,
    allergens: "",
    constituents: "",
    source: "Dữ liệu do bếp nhập",
    dataStatus: "UNKNOWN",
    dietaryClass: "UNKNOWN",
    inventoryMode: "DAILY",
    packSize: 25,
    packUnit: "g",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await save({
          ...v,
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
            value={v.unit}
            onChange={(e) =>
              setV({
                ...v,
                unit: e.target.value,
                step: e.target.value === "gói" ? 1 : 5,
              })
            }
          >
            <option>g</option>
            <option>ml</option>
            <option>gói</option>
          </select>
        </Field>
        <Field
          label={`Kcal trên 100 ${v.unit === "gói" ? v.packUnit : v.unit}`}
        >
          <input
            type="number"
            min={0}
            value={v.kcal}
            onChange={(e) => setV({ ...v, kcal: Number(e.target.value) })}
          />
        </Field>
      </div>
      {v.unit === "gói" && (
        <div className="form-grid">
          <Field label="Khối lượng / thể tích một gói">
            <input
              type="number"
              min={1}
              value={v.packSize}
              onChange={(e) => setV({ ...v, packSize: Number(e.target.value) })}
            />
          </Field>
          <Field label="Đơn vị cỡ gói">
            <select
              value={v.packUnit}
              onChange={(e) => setV({ ...v, packUnit: e.target.value })}
            >
              <option>g</option>
              <option>ml</option>
            </select>
          </Field>
        </div>
      )}
      <Field label="Bước cân / chia">
        <input
          type="number"
          min={1}
          value={v.step}
          onChange={(e) => setV({ ...v, step: Number(e.target.value) })}
        />
      </Field>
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
          <option value="UNKNOWN">Chưa xác định</option>
          <option value="PLANT">Thực vật</option>
          <option value="MEAT">Thịt / gia cầm</option>
          <option value="FISH">Cá / nước dùng có cá</option>
          <option value="SEAFOOD">Hải sản khác</option>
          <option value="EGG">Trứng</option>
          <option value="DAIRY">Sữa</option>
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
