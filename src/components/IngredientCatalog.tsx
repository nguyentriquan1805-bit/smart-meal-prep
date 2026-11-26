"use client";
import { useState } from "react";
import type { Ingredient } from "@/lib/types";
import { api, Drawer, Field, Notice, errorText } from "./ui";
export default function IngredientCatalog({
  ingredients,
  refresh,
}: {
  ingredients: Ingredient[];
  refresh: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Ingredient | null>(null),
    [query, setQuery] = useState(""),
    [message, setMessage] = useState("");
  return (
    <section>
      <h2>Danh mục nguyên liệu</h2>
      <p>
        Hoàn thiện nguyên liệu chưa xác minh trước khi đưa vào công thức được
        duyệt. Mã ổn định được giữ cho lịch sử phiếu và đơn.
      </p>
      <Field label="Tìm nguyên liệu">
        <input value={query} onChange={(e) => setQuery(e.target.value)} />
      </Field>
      {message && <Notice>{message}</Notice>}
      <div className="recipe-library-grid">
        {ingredients
          .filter((i) =>
            (i.name + " " + i.id)
              .toLocaleLowerCase("vi")
              .includes(query.toLocaleLowerCase("vi")),
          )
          .map((i) => (
            <article key={i.id} className="recipe-library-card">
              <h3>{i.name}</h3>
              <p>
                {i.unit} · {i.category ?? "Chưa phân nhóm"} ·{" "}
                {i.data_status === "KNOWN" ? "Đã xác minh" : "Chưa hoàn chỉnh"}
              </p>
              <p className="small">
                {i.inventory_mode === "PANTRY" ? "Dùng dần" : "Dùng đúng ngày"}{" "}
                ·{" "}
                {i.weight_basis === "RAW"
                  ? "Cân trước sơ chế"
                  : i.weight_basis === "PREPPED"
                    ? "Cân sau sơ chế"
                    : "Chưa xác nhận cách cân"}
              </p>
              <button className="secondary" onClick={() => setEditing(i)}>
                {i.data_status === "KNOWN"
                  ? "Sửa thông tin"
                  : "Hoàn thiện dữ liệu"}
              </button>
            </article>
          ))}
      </div>
      {editing && (
        <Drawer title={"Sửa " + editing.name} onClose={() => setEditing(null)}>
          <IngredientEditor
            key={editing.id + "-" + editing.version}
            ingredient={editing}
            save={async (body) => {
              const result = await api("kitchen/ingredient-update", body);
              await refresh();
              setEditing(null);
              setMessage(
                "Đã lưu. " +
                  result.affectedRecipes.length +
                  " công thức cần kiểm tra lại; " +
                  result.affectedOrders.length +
                  " đơn đang thực hiện được gắn cảnh báo.",
              );
            }}
          />
        </Drawer>
      )}
    </section>
  );
}
function IngredientEditor({
  ingredient: i,
  save,
}: {
  ingredient: Ingredient;
  save: (body: unknown) => Promise<void>;
}) {
  const [v, setV] = useState({
    id: i.id,
    version: i.version ?? 1,
    name: i.name,
    unit: i.unit,
    kcal: Number(i.kcal_100),
    step: Number(i.step),
    allergens: i.allergens.join(", "),
    constituents: i.constituents.join(", "),
    source: i.source,
    dataStatus: i.data_status,
    dietaryClass: i.dietary_class ?? "UNKNOWN",
    inventoryMode: i.inventory_mode ?? "DAILY",
    category: i.category ?? "Chưa phân nhóm",
    weightBasis: i.weight_basis ?? "UNCONFIRMED",
    conversions: i.conversions ?? [],
    packSize: i.pack_size ?? 25,
    packUnit: i.pack_unit ?? "g",
    reason: "",
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await save({
            ...v,
            allergens: v.allergens
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            constituents: v.constituents
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          });
        } catch (e) {
          setError(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && <Notice error>{error}</Notice>}
      <p>
        Mã: <strong>{i.id}</strong> · phiên bản {v.version}. Sửa thông tin sẽ
        yêu cầu kiểm tra lại công thức phụ thuộc, giữ nguyên đơn đã mua.
      </p>
      <Field label="Tên">
        <input
          value={v.name}
          required
          onChange={(e) => setV({ ...v, name: e.target.value })}
        />
      </Field>
      <Field label="Nhóm nguyên liệu">
        <input
          value={v.category}
          required
          onChange={(e) => setV({ ...v, category: e.target.value })}
        />
      </Field>
      <div className="form-grid">
        <Field label="Đơn vị chuẩn">
          <select
            value={v.unit}
            onChange={(e) => setV({ ...v, unit: e.target.value })}
          >
            <option>g</option>
            <option>ml</option>
            <option>gói</option>
          </select>
        </Field>
        <Field label="Kcal trên 100 đơn vị khối lượng/thể tích">
          <input
            type="number"
            min="0"
            max="10000"
            value={v.kcal}
            required
            onChange={(e) => setV({ ...v, kcal: Number(e.target.value) })}
          />
        </Field>
        <Field label="Bước cân/chia">
          <input
            type="number"
            min="0.001"
            step="0.001"
            value={v.step}
            required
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
      <Field label="Cách lưu kho">
        <select
          value={v.inventoryMode}
          onChange={(e) =>
            setV({
              ...v,
              inventoryMode: e.target.value as typeof v.inventoryMode,
            })
          }
        >
          <option value="DAILY">Dùng đúng ngày</option>
          <option value="PANTRY">Dùng dần</option>
        </select>
      </Field>
      <Field label="Dị ứng, phân cách bằng dấu phẩy">
        <input
          value={v.allergens}
          onChange={(e) => setV({ ...v, allergens: e.target.value })}
        />
      </Field>
      <Field label="Thành phần trong sốt/gia vị, phân cách bằng dấu phẩy">
        <input
          value={v.constituents}
          onChange={(e) => setV({ ...v, constituents: e.target.value })}
        />
      </Field>
      <Field label="Nhóm thực phẩm đã xác minh">
        <select
          value={v.dietaryClass}
          onChange={(e) =>
            setV({
              ...v,
              dietaryClass: e.target.value as typeof v.dietaryClass,
            })
          }
        >
          {[
            ["UNKNOWN", "Chưa xác định"],
            ["PLANT", "Thực vật"],
            ["MEAT", "Thịt"],
            ["FISH", "Cá"],
            ["SEAFOOD", "Hải sản"],
            ["EGG", "Trứng"],
            ["DAIRY", "Sữa"],
          ].map(([id, name]) => (
            <option value={id} key={id}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Nguồn dinh dưỡng / xác minh">
        <input
          value={v.source}
          minLength={5}
          required
          onChange={(e) => setV({ ...v, source: e.target.value })}
        />
      </Field>
      {v.unit === "gói" && (
        <div className="form-grid">
          <Field label="Lượng trong một gói">
            <input
              type="number"
              min="0.001"
              step="0.001"
              value={v.packSize}
              onChange={(e) => setV({ ...v, packSize: Number(e.target.value) })}
            />
          </Field>
          <Field label="Đơn vị trong gói">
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
      <details>
        <summary>Quy đổi đơn vị đã xác nhận ({v.conversions.length})</summary>
        <p className="small">
          Một đơn vị nhập bằng bao nhiêu đơn vị chuẩn. Chỉ thêm sau khi bếp
          cân/đo và xác nhận.
        </p>
        {v.conversions.map((c, index) => (
          <div className="form-grid" key={index}>
            <Field label="Đơn vị nhập">
              <input
                value={c.unit}
                required
                onChange={(e) =>
                  setV({
                    ...v,
                    conversions: v.conversions.map((x, j) =>
                      j === index ? { ...x, unit: e.target.value } : x,
                    ),
                  })
                }
              />
            </Field>
            <Field label={"Bằng số " + v.unit}>
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={c.factor}
                required
                onChange={(e) =>
                  setV({
                    ...v,
                    conversions: v.conversions.map((x, j) =>
                      j === index
                        ? { ...x, factor: Number(e.target.value) }
                        : x,
                    ),
                  })
                }
              />
            </Field>
            <Field label="Căn cứ xác nhận">
              <input
                value={c.source}
                required
                minLength={5}
                onChange={(e) =>
                  setV({
                    ...v,
                    conversions: v.conversions.map((x, j) =>
                      j === index ? { ...x, source: e.target.value } : x,
                    ),
                  })
                }
              />
            </Field>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setV({
                  ...v,
                  conversions: v.conversions.filter((_, j) => j !== index),
                })
              }
            >
              Bỏ quy đổi
            </button>
          </div>
        ))}
        <button
          type="button"
          className="secondary"
          disabled={v.conversions.length >= 20}
          onClick={() =>
            setV({
              ...v,
              conversions: [
                ...v.conversions,
                { unit: "", factor: 1, source: "" },
              ],
            })
          }
        >
          Thêm quy đổi
        </button>
      </details>
      <Field label="Trạng thái xác minh">
        <select
          value={v.dataStatus}
          onChange={(e) => setV({ ...v, dataStatus: e.target.value })}
        >
          <option value="UNKNOWN">Chưa hoàn chỉnh</option>
          <option value="KNOWN">Đã xác minh</option>
        </select>
      </Field>
      <Field label="Lý do thay đổi">
        <textarea
          value={v.reason}
          required
          minLength={5}
          onChange={(e) => setV({ ...v, reason: e.target.value })}
        />
      </Field>
      <button disabled={busy}>
        {busy ? "Đang lưu…" : "Lưu thông tin và đối chiếu phụ thuộc"}
      </button>
    </form>
  );
}
