"use client";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import type { Recipe } from "@/lib/types";
import type { SourceRecipe, SourceMapping } from "@/lib/recipe-source";
import { api, errorText, Field, Notice } from "./ui";
import { ingredientNamesMatch } from "@/lib/ingredient-match";
export type SourcePreview = SourceRecipe & {
  mappings: SourceMapping[];
  previewToken: string;
};
type Preview = SourcePreview;
export default function SourceRecipes({
  data,
  week,
  setWeek,
  imported,
  initialSources = [],
}: {
  data: ViewData;
  week: string;
  setWeek: (week: string) => void;
  imported: (recipe: Recipe) => Promise<void>;
  initialSources?: SourcePreview[];
}) {
  const [sources, setSources] = useState<Preview[]>(initialSources),
    [selected, setSelected] = useState<Preview | null>(null),
    [query, setQuery] = useState(""),
    [url, setUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [warnings, setWarnings] = useState<string[]>([]);
  async function load(path: string, body: unknown) {
    setBusy(true);
    setError("");
    setWarnings([]);
    setSelected(null);
    try {
      const result = await api(path, body);
      setSources(result.sources);
      setWarnings(result.warnings ?? []);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Công thức từ nguồn" className="source-library">
      <h2>Tìm món từ nguyên liệu trong bếp</h2>
      <p>
        Tìm tại{" "}
        <a href="https://monngonmoingay.com/" target="_blank" rel="noreferrer">
          Món Ngon Mỗi Ngày
        </a>
        , đối chiếu định lượng gốc rồi nhập công thức để bếp duyệt. Các nguyên
        liệu thiếu hoặc đơn vị chưa rõ cần được xác nhận đầy đủ. Kết quả chỉ giữ
        trong phiên đang xem; tải lại trang sẽ cần kéo lại nguồn.
      </p>
      <form
        className="menu-generation"
        onSubmit={(e) => {
          e.preventDefault();
          void load("kitchen/source-search", {
            week,
            ...(query.trim() ? { query: query.trim() } : {}),
          });
        }}
      >
        <div className="form-grid">
          <Field label="Tuần sử dụng nguyên liệu · thứ Hai">
            <input
              required
              type="date"
              value={week}
              onChange={(e) => setWeek(e.target.value)}
            />
          </Field>
          <Field
            label="Nguyên liệu muốn tìm"
            hint="Để trống để dùng tên nguyên liệu đang có trong kho tuần."
          >
            <input
              maxLength={60}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ví dụ: gà, bông cải"
            />
          </Field>
        </div>
        <button disabled={busy}>
          {busy ? "Đang tìm và đọc công thức…" : "Tìm công thức theo kho tuần"}
        </button>
      </form>
      <details className="menu-constraints">
        <summary>Nhập từ link món cụ thể</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load("kitchen/source-preview", { url });
          }}
        >
          <Field label="Link món trên Món Ngon Mỗi Ngày">
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://monngonmoingay.com/ten-mon/"
            />
          </Field>
          <button className="secondary" disabled={busy}>
            Đọc công thức từ link
          </button>
        </form>
      </details>
      {error && <Notice error>{error}</Notice>}
      {!!warnings.length && <Notice>{warnings.join(" · ")}</Notice>}
      {!sources.length && !busy && (
        <p>Chưa có công thức nguồn. Tìm theo kho hoặc nhập link món ở trên.</p>
      )}
      {selected ? (
        <SourceReview
          key={selected.id}
          source={selected}
          data={data}
          week={week}
          cancel={() => setSelected(null)}
          imported={imported}
        />
      ) : (
        <div className="recipe-card-grid">
          {sources.map((source) => {
            const matched = source.mappings.filter(
              (m) => m.ingredientId && m.batchQuantity > 0,
            ).length;
            return (
              <article className="recipe-library-card" key={source.id}>
                <h3>{source.name}</h3>
                <p>
                  {source.servings
                    ? `${source.servings} người theo nguồn`
                    : "Chưa rõ số người"}{" "}
                  ·{" "}
                  {source.minutes
                    ? `${source.minutes} phút`
                    : "Chưa rõ thời gian"}
                </p>
                <p>
                  {matched}/{source.ingredients.length} nguyên liệu khớp tên và
                  đơn vị. Cần đối chiếu kho tuần trước khi nhập.
                </p>
                <p className="small">
                  <a href={source.url} target="_blank" rel="noreferrer">
                    Xem công thức gốc
                  </a>
                </p>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => setSelected(source)}
                >
                  Khớp nguyên liệu & định lượng
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
function SourceReview({
  source,
  data,
  week,
  cancel,
  imported,
}: {
  source: Preview;
  data: ViewData;
  week: string;
  cancel: () => void;
  imported: (recipe: Recipe) => Promise<void>;
}) {
  const [mappings, setMappings] = useState(source.mappings),
    [servings, setServings] = useState(source.servings ?? 0),
    [price, setPrice] = useState(0),
    [minutes, setMinutes] = useState(source.minutes ?? 0),
    [tools, setTools] = useState(""),
    [steps, setSteps] = useState(source.steps.join("\n")),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function update(index: number, value: Partial<SourceMapping>) {
    setConfirmed(false);
    setMappings(mappings.map((m, i) => (i === index ? { ...m, ...value } : m)));
  }
  const shortages = mappings.flatMap((m) => {
    const i = data.ingredients.find((i) => i.id === m.ingredientId);
    const row = data.weeklyStock?.find(
      (s) => s.week_start === week && s.ingredient_id === m.ingredientId,
    );
    return i &&
      (!row || Number(row.actual ?? row.expected) - Number(row.reserved) <= 0)
      ? [i.name]
      : [];
  });
  return (
    <form
      className="source-review"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const result = await api("kitchen/source-import", {
            previewToken: source.previewToken,
            servings,
            mappings,
            day: week,
            price,
            minutes,
            tools: tools
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            steps: steps
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean),
            confirmed,
          });
          await imported(result.recipe);
        } catch (e) {
          setError(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="section-head compact">
        <h3>{source.name}</h3>
        <button className="text-button" type="button" onClick={cancel}>
          Quay lại danh sách nguồn
        </button>
      </div>
      <p>
        <a href={source.url} target="_blank" rel="noreferrer">
          Đối chiếu công thức gốc
        </a>{" "}
        · {source.provider}
      </p>
      <p className="small">
        Lấy lúc {new Date(source.fetchedAt).toLocaleString("vi-VN")}. Nhập lượng
        cho toàn bộ công thức gốc; hệ thống chia theo số người và làm tròn lên
        bước cân của kho. Công thức nhập vẫn là bản nháp.
      </p>
      <Field label="Số người của toàn bộ công thức gốc">
        <input
          required
          type="number"
          min={1}
          max={100}
          value={servings || ""}
          onChange={(e) => {
            setConfirmed(false);
            setServings(Number(e.target.value));
          }}
        />
      </Field>
      {source.ingredients.map((line, index) => {
        const mapping = mappings[index],
          ingredient = data.ingredients.find(
            (i) => i.id === mapping.ingredientId,
          );
        const portion =
          ingredient && servings > 0 && mapping.batchQuantity > 0
            ? Math.ceil(
                (mapping.batchQuantity / servings - 1e-8) /
                  Number(ingredient.step),
              ) * Number(ingredient.step)
            : null;
        return (
          <fieldset className="source-ingredient" key={index}>
            <legend>Nguyên liệu {index + 1}</legend>
            <p>
              <strong>{line.text}</strong>
            </p>
            <div className="form-grid">
              <Field label="Nguyên liệu tương ứng trong kho">
                <select
                  required
                  value={mapping.ingredientId}
                  onChange={(e) =>
                    update(index, {
                      ingredientId: e.target.value,
                      batchQuantity: 0,
                    })
                  }
                >
                  <option value="">Chọn đúng nguyên liệu</option>
                  {data.ingredients
                    .filter(
                      (i) =>
                        i.data_status === "KNOWN" &&
                        ingredientNamesMatch(line.name, i.name),
                    )
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} · {i.unit}
                      </option>
                    ))}
                </select>
              </Field>
              <Field
                label={`Lượng cả công thức gốc (${ingredient?.unit ?? "chọn nguyên liệu trước"})`}
                hint={
                  line.amount !== null
                    ? `Nguồn ghi ${line.amount} ${line.unit}; xác nhận quy đổi sang đơn vị kho.`
                    : "Nguồn chưa có gram/ml rõ ràng. Bếp phải cân hoặc xác nhận quy đổi."
                }
              >
                <input
                  required
                  type="number"
                  min={0.001}
                  step="any"
                  max={1000000}
                  value={mapping.batchQuantity || ""}
                  onChange={(e) =>
                    update(index, { batchQuantity: Number(e.target.value) })
                  }
                />
              </Field>
            </div>
            {portion !== null && (
              <p className="small">
                Sau chia và làm tròn:{" "}
                <strong>
                  {portion} {ingredient?.unit}/phần
                </strong>
                .
              </p>
            )}
          </fieldset>
        );
      })}
      {!!shortages.length && (
        <Notice>
          Tuần này chưa có kho khả dụng: {[...new Set(shortages)].join(", ")}.
          Bổ sung đầy đủ đúng nguyên liệu trong kho tuần trước khi nhập món;
          không thay bằng loại khác.
        </Notice>
      )}
      <div className="form-grid">
        <Field label="Giá bán bếp xác nhận / phần (đ)">
          <input
            required
            type="number"
            min={10000}
            max={1000000}
            value={price || ""}
            onChange={(e) => {
              setConfirmed(false);
              setPrice(Number(e.target.value));
            }}
          />
        </Field>
        <Field
          label="Tổng thời gian khách chuẩn bị + nấu (phút)"
          hint="Tính toàn bộ việc khách phải làm tại nhà. Chỉ tính nước dùng/gia vị đã chuẩn bị sẵn khi bếp thực sự cung cấp trong kit và đã sửa hướng dẫn tương ứng."
        >
          <input
            required
            type="number"
            min={5}
            max={120}
            value={minutes || ""}
            onChange={(e) => {
              setConfirmed(false);
              setMinutes(Number(e.target.value));
            }}
          />
        </Field>
      </div>
      <Field label="Dụng cụ" hint="Phân cách bằng dấu phẩy.">
        <input
          required
          value={tools}
          onChange={(e) => {
            setConfirmed(false);
            setTools(e.target.value);
          }}
          placeholder="Chảo, dao, thớt"
        />
      </Field>
      {!source.instructionsComplete && (
        <Notice>
          Phần hướng dẫn nguồn chỉ đọc được một đoạn. Bếp cần mở link gốc, viết
          lại và kiểm tra đầy đủ các bước trước khi duyệt.
        </Notice>
      )}
      <Field
        label="Hướng dẫn bếp đã đối chiếu"
        hint="Ít nhất 3 bước, mỗi bước một dòng. Viết lại hướng dẫn của bếp, kiểm tra đủ toàn bộ nguyên liệu và cách nấu."
      >
        <textarea
          required
          rows={8}
          value={steps}
          onChange={(e) => {
            setConfirmed(false);
            setSteps(e.target.value);
          }}
        />
      </Field>
      <label className="check-line">
        <input
          type="checkbox"
          required
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>
          Đã đối chiếu nguồn, tất cả nguyên liệu, số người, lượng quy đổi/làm
          tròn, tổng thời gian khách chuẩn bị + nấu và hướng dẫn của bếp.
        </span>
      </label>
      {error && <Notice error>{error}</Notice>}
      <button disabled={busy || !confirmed}>
        {busy ? "Đang nhập công thức…" : "Nhập công thức nháp & mở duyệt"}
      </button>
    </form>
  );
}
