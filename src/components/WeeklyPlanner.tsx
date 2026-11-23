"use client";
import { useEffect, useRef, useState } from "react";
import type { Profile, Session, Wallet } from "@/lib/types";
import {
  today,
  addDays,
  dateLabel,
  currency,
  energyEstimate,
} from "@/lib/domain";
import { profileSchema } from "@/lib/validation";
import { api, errorText, Field, Notice } from "./ui";
import { CreditStrip } from "./Credits";
const steps = ["Hồ sơ", "Năng lượng", "Mục tiêu", "Lịch tuần", "Xác nhận"];
export default function WeeklyPlanner({
  initial,
  days,
  user,
  balance,
  resume = false,
  aiConfigured = false,
}: {
  initial?: Profile;
  days: string[];
  user: Session["user"];
  balance?: Wallet;
  resume?: boolean;
  aiConfigured?: boolean;
}) {
  const dates = (
    days.length
      ? days
      : Array.from({ length: 7 }, (_, i) => addDays(today(), i + 1))
  )
    .filter((d) => d > today())
    .slice(0, 7);
  const [p, setP] = useState<Profile>({
    age: 28,
    sex: "female",
    height: 160,
    weight: 55,
    activity: 1.375,
    goal: "healthy",
    servings: 1,
    likes: ["Món Việt"],
    dislikes: [],
    avoid: [],
    minutes: 30,
    budget: 1200000,
    save: false,
    diet: "TRADITIONAL",
    cookingSkill: "BASIC",
    workSchedule: "DAY",
    mealStyles: ["RICE", "NOODLES"],
    ...initial,
    slots: initial?.slots?.length
      ? initial.slots
      : dates.flatMap((day) => [
          { day, meal: "LUNCH" as const },
          { day, meal: "DINNER" as const },
        ]),
  });
  const [step, setStep] = useState(resume ? 4 : 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  const update = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setP((old) => ({ ...old, [key]: value }));
    setRequestId(crypto.randomUUID());
  };
  const energy = energyEstimate(p);
  const dayCount = new Set(p.slots.map((s) => s.day)).size;
  const paidOnly = !!balance?.free_plan_used;
  const hasQuota =
    !balance || !balance.free_plan_used || balance.plan_credits > 0;
  function check() {
    const result = profileSchema.safeParse(p);
    if (result.success) {
      setFields({});
      return true;
    }
    const relevant =
      step === 0
        ? [
            "age",
            "sex",
            "height",
            "weight",
            "activity",
            "servings",
            "targetWeight",
            "workSchedule",
          ]
        : step === 2
          ? [
              "goal",
              "likes",
              "dislikes",
              "avoid",
              "minutes",
              "budget",
              "diet",
              "cookingSkill",
              "mealStyles",
            ]
          : step === 3
            ? ["slots"]
            : step === 4
              ? Object.keys(p)
              : [];
    const issues = result.error.issues.filter((i) =>
      relevant.includes(String(i.path[0])),
    );
    setFields(
      Object.fromEntries(issues.map((i) => [String(i.path[0]), i.message])),
    );
    if (step === 4 && issues.length)
      setError(
        "Hồ sơ hoặc lịch chưa hợp lệ. Quay lại bước liên quan để chỉnh.",
      );
    return !issues.length;
  }
  async function submit() {
    if (!check()) return;
    if (step < 4) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!user) {
        const draft = await api("planner/profile-draft", p);
        location.href = `/auth?next=${encodeURIComponent(`/planner?input=${draft.id}`)}`;
        return;
      }
      const r = await api("ai/plans", { ...p, requestId });
      location.href = `/plan/${r.id}`;
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  async function goToCredits() {
    setBusy(true);
    setError("");
    try {
      const draft = await api("planner/profile-draft", p);
      const returnTo = `/planner?input=${draft.id}`;
      location.href = `/credits?returnTo=${encodeURIComponent(returnTo)}`;
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <div className="container planner-page page">
      <div className="page-intro">
        <h1>Một tuần ăn theo cách của bạn.</h1>
        <p>
          Hồ sơ, khẩu vị và lịch nấu giúp chọn đúng món và đúng lượng. Lần tạo
          thực đơn đầu tiên miễn phí cho tối đa 7 ngày.
        </p>
      </div>
      <CreditStrip balance={balance} onNavigateToCredits={goToCredits} />
      <div className="planner-layout">
        <div>
          <ol
            className="progress weekly-progress"
            aria-label="Tiến độ tạo thực đơn"
          >
            {steps.map((name, i) => (
              <li
                key={name}
                className={step >= i ? "active" : ""}
                aria-current={step === i ? "step" : undefined}
              >
                {i + 1}. {name}
              </li>
            ))}
          </ol>
          <form
            className="planner-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <h2 ref={heading} tabIndex={-1}>
              {
                [
                  "Hồ sơ của bạn",
                  "Hiểu mức năng lượng của bạn",
                  "Mục tiêu và khẩu vị",
                  "Những bữa bạn muốn nấu",
                  "Kiểm tra thực đơn trước khi tạo",
                ][step]
              }
            </h2>
            {step === 0 && (
              <>
                <div className="form-grid">
                  <Field label="Tuổi" error={fields.age}>
                    <input
                      type="number"
                      min={18}
                      max={80}
                      value={p.age}
                      onChange={(e) => update("age", Number(e.target.value))}
                    />
                  </Field>
                  <Field
                    label="Giới tính theo công thức"
                    hint="Dùng hệ số của công thức Mifflin–St Jeor."
                  >
                    <select
                      value={p.sex}
                      onChange={(e) =>
                        update("sex", e.target.value as Profile["sex"])
                      }
                    >
                      <option value="female">Nữ</option>
                      <option value="male">Nam</option>
                    </select>
                  </Field>
                  <Field label="Chiều cao (cm)" error={fields.height}>
                    <input
                      type="number"
                      min={120}
                      max={220}
                      value={p.height}
                      onChange={(e) => update("height", Number(e.target.value))}
                    />
                  </Field>
                  <Field label="Cân nặng (kg)" error={fields.weight}>
                    <input
                      type="number"
                      min={35}
                      max={200}
                      value={p.weight}
                      onChange={(e) => update("weight", Number(e.target.value))}
                    />
                  </Field>
                </div>
                <Field
                  label="Cân nặng mục tiêu (kg, không bắt buộc)"
                  error={fields.targetWeight}
                  hint="Giúp gợi ý hướng tăng, giảm hoặc duy trì; bạn có thể chỉnh mục tiêu ở bước 3."
                >
                  <input
                    type="number"
                    min={35}
                    max={200}
                    value={p.targetWeight ?? ""}
                    onChange={(e) => {
                      const n =
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value);
                      update("targetWeight", n);
                      if (n)
                        update(
                          "goal",
                          n > p.weight
                            ? "gain"
                            : n < p.weight
                              ? "lose"
                              : "healthy",
                        );
                    }}
                  />
                </Field>
                <Field label="Lịch sinh hoạt thường ngày">
                  <select
                    value={p.workSchedule || "DAY"}
                    onChange={(e) =>
                      update(
                        "workSchedule",
                        e.target.value as Profile["workSchedule"],
                      )
                    }
                  >
                    <option value="DAY">Chủ yếu ban ngày</option>
                    <option value="NIGHT">Thường làm ca đêm</option>
                    <option value="FLEXIBLE">Giờ giấc linh hoạt</option>
                  </select>
                </Field>
                <Field label="Mức vận động">
                  <select
                    value={p.activity}
                    onChange={(e) => update("activity", Number(e.target.value))}
                  >
                    <option value={1.2}>Ít vận động</option>
                    <option value={1.375}>Nhẹ · 1–3 buổi / tuần</option>
                    <option value={1.55}>Vừa · 3–5 buổi / tuần</option>
                    <option value={1.725}>Nhiều · 6–7 buổi / tuần</option>
                  </select>
                </Field>
                <fieldset>
                  <legend>Số người ăn</legend>
                  <div className="choice-group">
                    {[1, 2].map((n) => (
                      <label
                        className={`choice ${p.servings === n ? "selected" : ""}`}
                        key={n}
                      >
                        <input
                          type="radio"
                          name="people"
                          checked={p.servings === n}
                          onChange={() => {
                            update("servings", n as 1 | 2);
                            if (
                              p.budget ===
                              (p.servings === 1 ? 1200000 : 2400000)
                            )
                              update("budget", n === 1 ? 1200000 : 2400000);
                          }}
                        />
                        {n} người
                      </label>
                    ))}
                  </div>
                </fieldset>
                {p.servings === 2 && (
                  <Notice>
                    Một hồ sơ đại diện được áp dụng cho plan 2 người. Kcal tính
                    mỗi phần; khối lượng kit là tổng cho cả 2 phần.
                  </Notice>
                )}
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={p.save}
                    onChange={(e) => update("save", e.target.checked)}
                  />
                  Lưu hồ sơ cho lần sau
                </label>
                <p className="small">
                  Địa chỉ giao nhập riêng khi đặt kit. Nếu không lưu hồ sơ, thực
                  đơn chỉ giữ khẩu vị và điều kiện chọn món cần để đổi bữa.
                </p>
              </>
            )}
            {step === 1 && (
              <>
                <p>
                  Các con số dưới đây là ước tính từ thông tin bạn nhập. Đây là
                  bước giải thích, chưa tạo thực đơn hay trừ lượt.
                </p>
                <dl className="energy-table">
                  <div>
                    <dt>BMR · năng lượng khi nghỉ</dt>
                    <dd>{energy.bmr} kcal / ngày</dd>
                  </div>
                  <div>
                    <dt>TDEE · gồm mức vận động</dt>
                    <dd>{energy.tdee} kcal / ngày</dd>
                  </div>
                </dl>
                <div className="nutrition-estimate">
                  <strong>Cách dùng con số này</strong>
                  <span>
                    Bước tiếp theo áp dụng hệ số mục tiêu để tính mức kcal tham
                    chiếu. Món chỉ được chọn trong các công thức và giới hạn
                    khẩu phần đã được bếp duyệt.
                  </span>
                </div>
                <p className="small">
                  MVP chưa thu vòng cổ/eo/mông và chưa có đủ dữ liệu macro để
                  ước tính tỷ lệ mỡ hoặc cho chỉnh protein/carb/fat. Các chỉ số
                  này không được tự suy đoán.
                </p>
              </>
            )}
            {step === 2 && (
              <>
                <fieldset>
                  <legend>Mục tiêu</legend>
                  <div className="choice-group">
                    {[
                      ["lose", "Giảm cân"],
                      ["healthy", "Duy trì / ăn lành mạnh"],
                      ["gain", "Tăng cân"],
                    ].map(([v, label]) => (
                      <label
                        className={`choice ${p.goal === v ? "selected" : ""}`}
                        key={v}
                      >
                        <input
                          type="radio"
                          name="goal"
                          checked={p.goal === v}
                          onChange={() => update("goal", v as Profile["goal"])}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="nutrition-estimate">
                  <strong>{energy.goalCalories} kcal / ngày · ước tính</strong>
                  <span>
                    Hệ số mục tiêu{" "}
                    {p.goal === "lose"
                      ? "90%"
                      : p.goal === "gain"
                        ? "110%"
                        : "100%"}{" "}
                    TDEE. Mỗi bữa trưa/tối được phân bổ khoảng{" "}
                    {Math.round(energy.goalCalories * 0.35)} kcal / phần (35%).
                    Sáng và bữa phụ nằm ngoài kit của MVP.
                  </span>
                </div>
                <Field label="Kiểu ăn">
                  <select
                    value={p.diet || "TRADITIONAL"}
                    onChange={(e) =>
                      update("diet", e.target.value as Profile["diet"])
                    }
                  >
                    <option value="TRADITIONAL">Thông thường</option>
                    <option value="VEGETARIAN">
                      Ăn chay · có thể dùng trứng/sữa
                    </option>
                    <option value="VEGAN">Thuần chay</option>
                    <option value="PESCATARIAN">
                      Ăn cá/hải sản · không thịt
                    </option>
                  </select>
                </Field>
                <p className="small">
                  Kiểu ăn được lọc theo nguồn gốc từng nguyên liệu, cả nước dùng
                  và sốt. Thực đơn hiện là món Việt do bếp duyệt; lựa chọn thuần
                  chay còn ít và có thể lặp món.
                </p>
                <Choices
                  title="Món bạn thích"
                  values={[
                    "Món Việt",
                    "Thịt bò",
                    "Thịt gà",
                    "Cá",
                    "Hải sản",
                    "Món chay",
                    "Bún bò",
                  ]}
                  selected={p.likes}
                  onChange={(v) => update("likes", v)}
                />
                <Choices
                  title="Món không thích"
                  values={["Thịt bò", "Thịt gà", "Cá", "Tôm", "Đậu hũ", "Nấm"]}
                  selected={p.dislikes}
                  onChange={(v) => update("dislikes", v)}
                />
                <Choices
                  title="Thành phần cần tránh"
                  values={[
                    "Đậu nành",
                    "Lúa mì",
                    "Mè",
                    "Cá",
                    "Giáp xác",
                    "Trứng",
                    "Sữa",
                    "Các loại hạt",
                  ]}
                  selected={p.avoid}
                  onChange={(v) => update("avoid", v)}
                />
                <p className="small">
                  Bộ lọc dùng cả thành phần bên trong sốt và gia vị. Công thức
                  chưa đủ dữ liệu được loại khỏi gợi ý.
                </p>
                <div className="form-grid">
                  <Field label="Kỹ năng nấu ăn">
                    <select
                      value={p.cookingSkill || "BASIC"}
                      onChange={(e) =>
                        update(
                          "cookingSkill",
                          e.target.value as Profile["cookingSkill"],
                        )
                      }
                    >
                      <option value="BEGINNER">Mới bắt đầu · chỉ món dễ</option>
                      <option value="BASIC">Cơ bản · món dễ và vừa</option>
                      <option value="CONFIDENT">
                        Tự tin · mọi mức đã duyệt
                      </option>
                    </select>
                  </Field>
                  <Field label="Thời gian nấu tối đa" error={fields.minutes}>
                    <select
                      value={p.minutes}
                      onChange={(e) =>
                        update("minutes", Number(e.target.value))
                      }
                    >
                      <option value={15}>15 phút</option>
                      <option value={20}>20 phút</option>
                      <option value={30}>30 phút</option>
                      <option value={45}>45 phút</option>
                    </select>
                  </Field>
                  <Field
                    label="Ngân sách tiền kit (VND)"
                    hint="Ngân sách cho toàn bộ các bữa đã chọn, chưa gồm phí giao."
                    error={fields.budget}
                  >
                    <input
                      type="number"
                      min={50000}
                      max={3000000}
                      step={10000}
                      value={p.budget}
                      onChange={(e) => update("budget", Number(e.target.value))}
                    />
                  </Field>
                </div>
                <fieldset>
                  <legend>Ưu tiên loại bữa</legend>
                  <div className="choice-group">
                    {[
                      ["RICE", "Món cơm"],
                      ["NOODLES", "Món bún/nước"],
                    ].map(([v, label]) => (
                      <label
                        className={`choice ${p.mealStyles?.includes(v as "RICE" | "NOODLES") ? "selected" : ""}`}
                        key={v}
                      >
                        <input
                          type="checkbox"
                          checked={
                            !!p.mealStyles?.includes(v as "RICE" | "NOODLES")
                          }
                          onChange={(e) =>
                            update(
                              "mealStyles",
                              e.target.checked
                                ? [
                                    ...(p.mealStyles || []),
                                    v as "RICE" | "NOODLES",
                                  ]
                                : (p.mealStyles || []).filter((x) => x !== v),
                            )
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  <p className="small">
                    Dùng để xếp hạng trong các món hợp lệ. Với lịch ca đêm, hệ
                    thống ưu tiên thêm món nấu nhanh; bạn vẫn chọn ngày và ca
                    nhận ở các bước sau.
                  </p>
                </fieldset>
              </>
            )}
            {step === 3 && (
              <>
                <p>
                  Chọn ngày dự kiến nấu trong một tuần, mỗi ngày ít nhất một
                  bữa. Tối đa 7 ngày, 14 kit trưa và tối.
                </p>
                <div className="button-row schedule-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      update(
                        "slots",
                        dates.flatMap((day) => [
                          { day, meal: "LUNCH" as const },
                          { day, meal: "DINNER" as const },
                        ]),
                      )
                    }
                  >
                    Trưa & tối cả tuần
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      update(
                        "slots",
                        dates.map((day) => ({ day, meal: "DINNER" as const })),
                      )
                    }
                  >
                    Chỉ bữa tối cả tuần
                  </button>
                </div>
                <div
                  className="schedule"
                  role="group"
                  aria-label="Chọn lịch ăn"
                >
                  <div className="schedule-head">
                    <span>Ngày nấu</span>
                    <span>Bữa trưa</span>
                    <span>Bữa tối</span>
                  </div>
                  {dates.map((day) => (
                    <div className="schedule-row" key={day}>
                      <strong>{dateLabel(day)}</strong>
                      {(["LUNCH", "DINNER"] as const).map((meal) => (
                        <label
                          key={meal}
                          className={
                            p.slots.some(
                              (s) => s.day === day && s.meal === meal,
                            )
                              ? "selected"
                              : ""
                          }
                        >
                          <input
                            type="checkbox"
                            checked={p.slots.some(
                              (s) => s.day === day && s.meal === meal,
                            )}
                            onChange={(e) =>
                              update(
                                "slots",
                                e.target.checked
                                  ? [...p.slots, { day, meal }]
                                  : p.slots.filter(
                                      (s) =>
                                        !(s.day === day && s.meal === meal),
                                    ),
                              )
                            }
                          />
                          <span className="sr-only">
                            {meal === "LUNCH" ? "Bữa trưa" : "Bữa tối"}{" "}
                            {dateLabel(day)}
                          </span>
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
                <p aria-live="polite">
                  <strong>
                    {dayCount} ngày · {p.slots.length} bữa · {p.servings} người
                  </strong>
                </p>
                {fields.slots && <Notice error>{fields.slots}</Notice>}
                <p className="small">
                  Kit giao cùng ngày nấu. Trưa nhận 10:00–12:00, tối nhận
                  16:00–18:00; có thể ghép kit tối vào ca trưa tại checkout. Phí
                  demo 15.000 ₫ / lượt.
                </p>
              </>
            )}
            {step === 4 && (
              <>
                <dl className="review-list">
                  <div>
                    <dt>Kiểu ăn / kỹ năng</dt>
                    <dd>
                      {p.diet === "VEGAN"
                        ? "Thuần chay"
                        : p.diet === "VEGETARIAN"
                          ? "Ăn chay"
                          : p.diet === "PESCATARIAN"
                            ? "Ăn cá, không thịt"
                            : "Thông thường"}{" "}
                      ·{" "}
                      {p.cookingSkill === "BEGINNER"
                        ? "Mới bắt đầu"
                        : p.cookingSkill === "CONFIDENT"
                          ? "Tự tin"
                          : "Cơ bản"}
                    </dd>
                  </div>
                  {p.targetWeight && (
                    <div>
                      <dt>Cân nặng mục tiêu</dt>
                      <dd>{p.targetWeight} kg</dd>
                    </div>
                  )}
                  <div>
                    <dt>Lịch đã chọn</dt>
                    <dd>
                      {dayCount} ngày · {p.slots.length} bữa
                    </dd>
                  </div>
                  <div>
                    <dt>Số người</dt>
                    <dd>{p.servings}</dd>
                  </div>
                  <div>
                    <dt>Mục tiêu mỗi bữa</dt>
                    <dd>
                      {Math.round(energy.goalCalories * 0.35)} kcal / phần ước
                      tính
                    </dd>
                  </div>
                  <div>
                    <dt>Ngân sách kit</dt>
                    <dd>{currency(p.budget)}</dd>
                  </div>
                  <div>
                    <dt>Thành phần cần tránh</dt>
                    <dd>{p.avoid.join(", ") || "Không chọn"}</dd>
                  </div>
                  <div>
                    <dt>Lượt sẽ sử dụng</dt>
                    <dd>{paidOnly ? "1 lượt tạo tuần" : "Lần đầu miễn phí"}</dd>
                  </div>
                </dl>
                <Notice>
                  {paidOnly
                    ? "Tạo một plan mới sẽ dùng 1 lượt tạo tuần khi thành công."
                    : "Bạn được tạo miễn phí một lần cho tối đa 7 ngày. Các lần tạo tuần hoặc đổi món sau dùng lượt nạp từ mã."}{" "}
                  Xem lại thực đơn và sửa form không mất lượt.
                </Notice>
                {!aiConfigured && (
                  <p className="small">
                    AI API chưa cấu hình. Bản demo tạo gợi ý theo tiêu chí và
                    minh họa cách tính lượt; thanh toán mô phỏng, không thu
                    tiền.
                  </p>
                )}
                {!hasQuota && (
                  <Notice error>
                    Bạn đã hết lượt tạo tuần.{" "}
                    <button
                      type="button"
                      className="inline-link"
                      disabled={busy}
                      onClick={goToCredits}
                    >
                      Mua gói lượt hoặc nạp mã
                    </button>{" "}
                    rồi quay lại tạo.
                  </Notice>
                )}
              </>
            )}
            {error && <Notice error>{error}</Notice>}
            {busy && (
              <Notice>
                {user
                  ? "Đang chọn món và kiểm tra nguyên liệu của cả tuần…"
                  : "Đang giữ hồ sơ để bạn đăng nhập…"}
              </Notice>
            )}
            <div className="form-actions">
              {step > 0 && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    setStep(step - 1);
                    setError("");
                  }}
                >
                  Quay lại
                </button>
              )}
              <button disabled={busy || (step === 4 && !hasQuota)}>
                {busy
                  ? "Đang xử lý…"
                  : step < 4
                    ? "Tiếp tục"
                    : !user
                      ? "Đăng nhập & tạo thực đơn"
                      : paidOnly
                        ? "Tạo thực đơn · 1 lượt"
                        : "Tạo thực đơn miễn phí"}
              </button>
            </div>
          </form>
        </div>
        <aside className="planner-aside">
          <img
            src="/images/dau-hu.png"
            alt="Thành phẩm cơm đậu hũ om nấm và rau xanh"
          />
          <h3>Cá nhân hóa có căn cứ.</h3>
          <p>
            Công thức đã duyệt, nguyên liệu đủ cho các bữa dùng chung, định
            lượng do hệ thống tính. Bạn xem giá thực tế trước khi đặt kit.
          </p>
          <dl>
            <div>
              <dt>Số người</dt>
              <dd>{p.servings}</dd>
            </div>
            <div>
              <dt>Lịch hiện tại</dt>
              <dd>
                {p.slots.length} bữa / {dayCount} ngày
              </dd>
            </div>
            <div>
              <dt>Ngân sách kit</dt>
              <dd>{currency(p.budget)}</dd>
            </div>
          </dl>
          <small>
            Gợi ý không âm thầm đổi lịch, món hay thành phần cần tránh. Điều
            kiện không đủ sẽ được nêu rõ.
          </small>
        </aside>
      </div>
    </div>
  );
}
function Choices({
  title,
  values,
  selected,
  onChange,
}: {
  title: string;
  values: string[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="multi-choices">
        {values.map((v) => (
          <label
            key={v}
            className={`choice ${selected.includes(v) ? "selected" : ""}`}
          >
            <input
              type="checkbox"
              checked={selected.includes(v)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, v]
                    : selected.filter((x) => x !== v),
                )
              }
            />
            {v}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
