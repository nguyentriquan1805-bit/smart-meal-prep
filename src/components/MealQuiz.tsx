"use client";
import Link from "next/link";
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
import {
  quizQuestions,
  quizGroups,
  applyQuizAnswer,
  toggleQuizValue,
  mealEnergyShare,
  quizPlanNotes,
  type QuizQuestion,
} from "@/lib/quiz";
import { api, errorText, Leaf } from "./ui";

const reviewStep = quizQuestions.length - 1;
const dietNames: Record<string, string> = {
  TRADITIONAL: "Truyền thống",
  VEGETARIAN: "Ăn chay",
  VEGAN: "Thuần chay",
  PESCATARIAN: "Ăn cá, không thịt",
  PALEO: "Paleo",
  MEDITERRANEAN: "Địa Trung Hải",
};
function initialProfile(initial: Profile | undefined, days: string[]): Profile {
  const dates = (
    days.length
      ? days
      : Array.from({ length: 7 }, (_, i) => addDays(today(), i + 1))
  )
    .filter((d) => d >= today())
    .slice(0, 7);
  return {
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
    survey: {
      version: 1,
      units: initial?.survey?.units || "METRIC",
      answers: initial?.survey?.answers || {},
    },
    slots: initial?.slots?.length
      ? initial.slots
      : dates.flatMap((day) => [
          { day, meal: "LUNCH" as const },
          { day, meal: "DINNER" as const },
        ]),
  };
}
function portraitPosition(art: number) {
  const cell = art < 2 ? art : art + 2;
  return ((cell % 4) * 100) / 3 + "% " + (cell >= 4 ? 48 : 0) + "%";
}
function ArrowBack() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m14 4-8 8 8 8"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function Check() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m4 10 4 4 8-8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function MealQuiz({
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
  const start = resume
    ? Math.max(
        0,
        quizQuestions.findIndex(
          (q) => q.id === (initial?.survey?.resumeStep || "review"),
        ),
      )
    : 0;
  const [p, setP] = useState<Profile>(() => initialProfile(initial, days));
  const [step, setStep] = useState(start);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [returnAfterEdit, setReturnAfterEdit] = useState(false);
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const heading = useRef<HTMLHeadingElement>(null);
  const advancing = useRef(false);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const storageKey = "mealprep:quiz:v2:" + (user?.id || "guest");
  const q = quizQuestions[step];
  const answer = p.survey?.answers[q.id];
  const energy = energyEstimate(p);
  const target = Math.round(energy.goalCalories * mealEnergyShare(p));
  const dayCount = new Set(p.slots.map((s) => s.day)).size;
  const hasQuota =
    !balance || !balance.free_plan_used || balance.plan_credits > 0;
  const units = p.survey?.units || "METRIC";
  const pounds = (n: number) => Math.round(n * 2.2046226218 * 10) / 10;
  const [storageAvailable, setStorageAvailable] = useState(false);
  useEffect(() => {
    if (!resume) {
      try {
        const stored = JSON.parse(sessionStorage.getItem(storageKey) || "null");
        const valid = stored && profileSchema.safeParse(stored.profile);
        if (
          valid?.success &&
          Number.isInteger(stored.step) &&
          stored.step >= 0 &&
          stored.step < quizQuestions.length
        ) {
          setP(valid.data);
          setStep(stored.step);
        }
      } catch {
        /* disabled storage must not block the questionnaire */
      }
    }
    setHydrated(true);
    return () => clearTimeout(autoTimer.current);
    // An owned server draft takes precedence over this tab's cache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ profile: p, step }));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  }, [p, step, hydrated, storageKey]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    advancing.current = false;
  }, [step]);
  function update<K extends keyof Profile>(key: K, value: Profile[K]) {
    setP((old) => ({ ...old, [key]: value }));
    setRequestId(crypto.randomUUID());
    setError("");
  }
  function move(next: number) {
    clearTimeout(autoTimer.current);
    setError("");
    setStep(Math.max(0, Math.min(reviewStep, next)));
  }
  function advance() {
    const next = returnAfterEdit ? reviewStep : step + 1;
    setReturnAfterEdit(false);
    move(next);
  }
  function editQuestion(id: string) {
    setReturnAfterEdit(true);
    move(quizQuestions.findIndex((question) => question.id === id));
  }
  function pick(value: string | number) {
    if (busy || advancing.current) return;
    let next: string | number | string[] = value;
    if (q.kind === "multi") {
      next = toggleQuizValue(
        Array.isArray(answer) ? answer : [],
        String(value),
      );
      if (
        q.id === "goals" &&
        next.includes(String(value)) &&
        ["LOSE", "GAIN"].includes(String(value))
      )
        next = next.filter((v) => v !== (value === "LOSE" ? "GAIN" : "LOSE"));
    }
    setP(applyQuizAnswer(p, q.id, next));
    setRequestId(crypto.randomUUID());
    setError("");
    if (q.kind === "single" && !["cookingSkill", "diet"].includes(q.id)) {
      advancing.current = true;
      autoTimer.current = setTimeout(advance, 160);
    }
  }
  function validationMessage(question: QuizQuestion): string {
    if (question.kind === "age") {
      if (!p.survey?.answers.ageRange) return "Chọn nhóm tuổi của bạn.";
      const [lo, hi] = String(p.survey.answers.ageRange).split("-").map(Number);
      if (!Number.isInteger(p.age) || p.age < lo || p.age > hi)
        return "Nhập tuổi chính xác từ " + lo + " đến " + hi + ".";
    }
    if (question.kind === "height" && (p.height < 120 || p.height > 220))
      return "Nhập chiều cao từ 120 đến 220 cm (hoặc tương đương ft/in).";
    if (question.kind === "weight" && (p.weight < 35 || p.weight > 200))
      return "Nhập cân nặng từ 35 đến 200 kg (hoặc tương đương lb).";
    if (
      question.kind === "targetWeight" &&
      p.targetWeight !== undefined &&
      (p.targetWeight < 35 || p.targetWeight > 200)
    )
      return "Nhập cân nặng mục tiêu từ 35 đến 200 kg hoặc bỏ qua.";
    if (
      question.kind === "setup" &&
      (!Number.isInteger(p.budget) || p.budget < 50000 || p.budget > 3000000)
    )
      return "Ngân sách tiền kit cần từ 50.000 đến 3.000.000 ₫.";
    if (question.kind === "schedule") {
      const parsed = profileSchema.safeParse(p);
      if (!parsed.success)
        return (
          parsed.error.issues.find((i) => i.path[0] === "slots")?.message || ""
        );
    }
    if (!question.optional && ["single", "multi"].includes(question.kind)) {
      const a = p.survey?.answers[question.id];
      if (a === undefined || (Array.isArray(a) && !a.length))
        return question.kind === "multi"
          ? "Chọn ít nhất một lựa chọn."
          : "Chọn một câu trả lời để tiếp tục.";
    }
    if (question.kind === "review" && !profileSchema.safeParse(p).success)
      return "Hồ sơ hoặc lịch chưa hợp lệ. Chọn Chỉnh để kiểm tra lại.";
    return "";
  }
  async function continueQuiz() {
    if (busy || advancing.current) return;
    const issue = validationMessage(q);
    if (issue) {
      setError(issue);
      return;
    }
    if (step < reviewStep) {
      const numericValue =
        q.kind === "height"
          ? p.height
          : q.kind === "weight"
            ? p.weight
            : q.kind === "targetWeight"
              ? p.targetWeight
              : undefined;
      if (numericValue !== undefined)
        setP(applyQuizAnswer(p, q.id, numericValue));
      advance();
      return;
    }
    if (!hasQuota) {
      await navigateWithDraft("credits");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!user) {
        await navigateWithDraft("auth");
        return;
      }
      const r = await api("ai/plans", { ...p, requestId });
      try {
        sessionStorage.removeItem(storageKey);
        sessionStorage.removeItem("mealprep:quiz:v2:guest");
      } catch {
        /* unavailable tab storage does not invalidate a saved plan */
      }
      window.location.assign("/plan/" + r.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  async function navigateWithDraft(destination: "auth" | "credits") {
    setBusy(true);
    setError("");
    try {
      const draft = await api("planner/profile-draft", {
        ...p,
        survey: { ...p.survey, resumeStep: q.id },
      });
      const returnTo = "/planner?input=" + draft.id;
      window.location.assign(
        destination === "auth"
          ? "/auth?next=" + encodeURIComponent(returnTo)
          : "/credits?returnTo=" + encodeURIComponent(returnTo),
      );
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  const questionReady = !validationMessage(q);
  const bodyArt = q.art === "body";
  const unitsToggle = (
    <div className="quiz-units" role="group" aria-label="Đơn vị đo">
      {(["METRIC", "IMPERIAL"] as const).map((u) => (
        <button
          type="button"
          key={u}
          className={units === u ? "selected" : ""}
          aria-pressed={units === u}
          onClick={() => update("survey", { ...p.survey!, units: u })}
        >
          {u === "METRIC" ? "cm / kg" : "ft / lb"}
        </button>
      ))}
    </div>
  );
  const options = q.options && (
    <div
      className={
        "quiz-options " +
        (q.columns ? "two-columns " : "") +
        (q.art ? "illustrated" : "")
      }
      role="group"
      aria-labelledby="quiz-title"
    >
      {q.options.map((o) => {
        const selected = Array.isArray(answer)
          ? answer.includes(o.value)
          : String(answer) === o.value;
        return (
          <button
            type="button"
            key={o.value}
            className={"quiz-option " + (selected ? "selected" : "")}
            aria-pressed={selected}
            onClick={() => pick(o.value)}
          >
            {o.art !== undefined ? (
              <span
                className={"quiz-art " + (bodyArt ? "body-art" : "")}
                style={{
                  backgroundPosition: bodyArt
                    ? (o.art * 100) / 3 +
                      "% " +
                      (((q.id === "targetShape" ? 2 : 0) +
                        (p.sex === "female" ? 1 : 0)) *
                        100) /
                        3 +
                      "%"
                    : portraitPosition(o.art),
                }}
                aria-hidden="true"
              />
            ) : o.icon ? (
              <span className="quiz-option-icon" aria-hidden="true">
                {o.icon}
              </span>
            ) : null}
            <span className="quiz-option-label">{o.label}</span>
            {q.kind === "multi" && (
              <span className="quiz-check" aria-hidden="true">
                {selected && <Check />}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="quiz-shell">
      <div className="quiz-top-line" aria-hidden="true">
        <span
          style={{ width: ((step + 1) / quizQuestions.length) * 100 + "%" }}
        />
      </div>
      <div className="quiz-wrap">
        <header className="quiz-header">
          {step > 0 ? (
            <button
              type="button"
              className="quiz-back"
              aria-label="Quay lại câu trước"
              disabled={busy}
              onClick={() => move(step - 1)}
            >
              <ArrowBack />
            </button>
          ) : (
            <Link href="/" className="quiz-back" aria-label="Về trang chủ">
              <ArrowBack />
            </Link>
          )}
          <span>
            {step === 0 ? (
              <span className="quiz-brand">
                <Leaf size={25} />
                <span>Meal-Prep</span>
              </span>
            ) : (
              quizGroups[q.group]
            )}
          </span>
          <Link href="/" className="quiz-exit">
            Thoát
          </Link>
        </header>
        {step > 0 && (
          <ol className="quiz-progress" aria-label="Tiến độ khảo sát">
            {quizGroups.map((group, i) => (
              <li
                key={group}
                className={i <= q.group ? "active" : ""}
                aria-current={i === q.group ? "step" : undefined}
              >
                <span className="quiz-progress-node" aria-hidden="true">
                  {i < q.group ? <Check /> : i + 1}
                </span>
                <span className="sr-only">
                  {group}
                  {i < q.group ? ", hoàn thành" : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
        <form
          data-question={q.id}
          className={"quiz-content " + (q.id === "sex" ? "quiz-intro" : "")}
          onSubmit={(e) => {
            e.preventDefault();
            continueQuiz();
          }}
          noValidate
        >
          {q.id === "sex" && (
            <div className="quiz-introduction">
              <p className="quiz-intro-title">
                Tạo thực đơn cá nhân hóa cho bạn
              </p>
              <span className="quiz-duration">Khảo sát khoảng 5 phút</span>
            </div>
          )}
          <h1
            id="quiz-title"
            className={q.id === "sex" ? "quiz-gender-title" : ""}
            ref={heading}
            tabIndex={-1}
          >
            {q.title}
          </h1>
          {q.help && q.id !== "sex" && (
            <p
              className={
                "quiz-help " + (q.kind === "scale" ? "quiz-quote" : "")
              }
            >
              {q.help}
            </p>
          )}
          {q.id === "sleep" || q.id === "water" ? (
            <div
              className="quiz-scene quiz-art"
              style={{
                backgroundPosition:
                  q.id === "water" ? "66.6667% 0%" : "100% 0%",
              }}
              aria-hidden="true"
            />
          ) : null}
          {options}
          {q.kind === "age" && answer && (
            <div className="quiz-number-field">
              <label htmlFor="quiz-age">Tuổi chính xác của bạn</label>
              <input
                id="quiz-age"
                aria-describedby="age-hint"
                type="number"
                inputMode="numeric"
                value={p.age || ""}
                min={18}
                max={80}
                onChange={(e) => update("age", Number(e.target.value))}
              />
              <small id="age-hint">
                Dùng tuổi chính xác để ước tính mức năng lượng.
              </small>
            </div>
          )}
          {q.kind === "height" && (
            <>
              {unitsToggle}
              {units === "METRIC" ? (
                <div className="quiz-number-field">
                  <label htmlFor="quiz-height">Chiều cao (cm)</label>
                  <input
                    id="quiz-height"
                    type="number"
                    inputMode="decimal"
                    min={120}
                    max={220}
                    value={p.height || ""}
                    onChange={(e) => update("height", Number(e.target.value))}
                  />
                  <span className="quiz-unit-label">cm</span>
                </div>
              ) : (
                <div className="quiz-height-imperial">
                  {[
                    {
                      id: "feet",
                      label: "Feet (ft)",
                      value: Math.floor(p.height / 2.54 / 12),
                    },
                    {
                      id: "inches",
                      label: "Inch (in)",
                      value: Math.round(((p.height / 2.54) % 12) * 10) / 10,
                    },
                  ].map((f, i) => (
                    <div className="quiz-number-field" key={f.id}>
                      <label htmlFor={f.id}>{f.label}</label>
                      <input
                        id={f.id}
                        type="number"
                        inputMode="decimal"
                        value={f.value || ""}
                        onChange={(e) => {
                          const feet =
                            i === 0
                              ? Number(e.target.value)
                              : Math.floor(p.height / 2.54 / 12);
                          const inches =
                            i === 1
                              ? Number(e.target.value)
                              : Math.round(((p.height / 2.54) % 12) * 10) / 10;
                          update(
                            "height",
                            Math.round((feet * 12 + inches) * 2.54 * 10) / 10,
                          );
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {(q.kind === "weight" || q.kind === "targetWeight") && (
            <>
              {unitsToggle}
              <div className="quiz-number-field">
                <label htmlFor="quiz-weight">
                  {q.kind === "weight"
                    ? "Cân nặng hiện tại"
                    : "Cân nặng mong muốn"}{" "}
                  ({units === "METRIC" ? "kg" : "lb"})
                </label>
                <input
                  id="quiz-weight"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={
                    (q.kind === "weight"
                      ? units === "METRIC"
                        ? p.weight
                        : pounds(p.weight)
                      : p.targetWeight === undefined
                        ? ""
                        : units === "METRIC"
                          ? p.targetWeight
                          : pounds(p.targetWeight)) || ""
                  }
                  onChange={(e) => {
                    const n =
                      e.target.value === ""
                        ? undefined
                        : Math.round(
                            Number(e.target.value) *
                              (units === "IMPERIAL" ? 1 / 2.2046226218 : 1) *
                              10,
                          ) / 10;
                    if (q.kind === "weight") update("weight", n || 0);
                    else {
                      update("targetWeight", n);
                      if (n !== undefined)
                        update(
                          "goal",
                          n > p.weight
                            ? "gain"
                            : n < p.weight
                              ? "lose"
                              : "healthy",
                        );
                    }
                  }}
                />
                <span className="quiz-unit-label">
                  {units === "METRIC" ? "kg" : "lb"}
                </span>
              </div>
              {q.kind === "targetWeight" && (
                <p className="quiz-small">
                  Không có ngày giảm cân được cam kết. Bạn có thể chỉnh mục tiêu
                  trước khi tạo.
                </p>
              )}
            </>
          )}
          {q.kind === "scale" && (
            <>
              <div
                className="quiz-scale"
                role="group"
                aria-label="Mức độ đồng ý"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    type="button"
                    aria-pressed={answer === n}
                    className={answer === n ? "selected" : ""}
                    key={n}
                    onClick={() => pick(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div className="quiz-scale-labels">
                <span>Hoàn toàn không</span>
                <span>Đúng ý tôi</span>
              </div>
            </>
          )}
          {q.kind === "bridge" && (
            <div className="quiz-recipe">
              <img
                src="/images/dau-hu.png"
                alt="Cơm đậu hũ om nấm, ảnh minh họa thành phẩm"
              />
              <div>
                <strong>Cơm đậu hũ om nấm</strong>
                <span>15 phút</span>
              </div>
              <p>Nguyên liệu được chia sẵn. Bạn nấu theo công thức của bếp.</p>
            </div>
          )}
          {q.id === "cookingSkill" && answer && (
            <div className="quiz-feedback">
              <strong>Đã hiểu!</strong>
              <p>
                {answer === "BEGINNER"
                  ? "Chúng tôi sẽ chỉ chọn món dễ, có hướng dẫn từng bước."
                  : answer === "BASIC"
                    ? "Ưu tiên công thức dễ làm, không cần kỹ thuật phức tạp."
                    : "Bạn có thể thử nhiều công thức hơn, trong đúng thời gian bạn có."}
              </p>
            </div>
          )}
          {q.id === "diet" && answer && (
            <div className="quiz-feedback">
              <p>
                {answer === "PALEO"
                  ? "Paleo loại ngũ cốc, đậu và sữa, kể cả trong sốt. Kho hiện có thể chưa đủ món; hệ thống sẽ báo rõ thay vì tự bỏ điều kiện."
                  : answer === "VEGAN" || answer === "VEGETARIAN"
                    ? "Bộ lọc kiểm cả nước dùng và sốt. Món chay trong kho hiện còn ít nên thực đơn tuần có thể lặp món."
                    : "Kiểu ăn được kiểm theo nguyên liệu đã khai báo. Bạn có thể chọn thêm thành phần cần tránh ở câu tiếp theo."}
              </p>
            </div>
          )}
          {q.kind === "setup" && (
            <div className="quiz-setup">
              <div
                className="quiz-options"
                role="group"
                aria-label="Số người ăn"
              >
                <button
                  type="button"
                  className="quiz-option selected"
                  aria-pressed={true}
                  onClick={() => update("servings", 1)}
                >
                  <span className="quiz-option-icon" aria-hidden="true">
                    🍽️
                  </span>
                  <span>1 người</span>
                </button>
              </div>
              <div className="quiz-number-field">
                <label>Chọn nhanh khoảng giá từ 300.000 ₫</label>
                <div
                  className="quiz-options two-columns"
                  role="group"
                  aria-label="Khoảng giá gợi ý"
                >
                  {[
                    { value: 300000, label: "300.000 ₫" },
                    { value: 500000, label: "500.000 ₫" },
                    { value: 800000, label: "800.000 ₫" },
                    { value: 1200000, label: "1.200.000 ₫" },
                    { value: 1500000, label: "1.500.000 ₫" },
                    { value: 2000000, label: "2.000.000 ₫" },
                  ].map((opt) => (
                    <button
                      type="button"
                      key={opt.value}
                      className={
                        "quiz-option " +
                        (p.budget === opt.value ? "selected" : "")
                      }
                      aria-pressed={p.budget === opt.value}
                      onClick={() => update("budget", opt.value)}
                    >
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="quiz-number-field">
                <label htmlFor="quiz-budget">Hoặc nhập ngân sách tiền kit (VND)</label>
                <input
                  id="quiz-budget"
                  type="number"
                  inputMode="numeric"
                  min={50000}
                  max={3000000}
                  step={10000}
                  value={p.budget || ""}
                  onChange={(e) => update("budget", Number(e.target.value))}
                />
                <small>
                  Cho toàn bộ các bữa đã chọn, chưa gồm phí giao. Bạn sẽ xem giá
                  thực tế trước khi đặt kit.
                </small>
              </div>
            </div>
          )}
          {q.kind === "schedule" && (
            <div className="quiz-calendar">
              <div className="quiz-calendar-shortcuts">
                <button
                  type="button"
                  onClick={() =>
                    update("slots", initialProfile(undefined, days).slots)
                  }
                >
                  Trưa & tối cả tuần
                </button>
                <button
                  type="button"
                  onClick={() =>
                    update(
                      "slots",
                      initialProfile(undefined, days).slots.filter(
                        (s) => s.meal === "DINNER",
                      ),
                    )
                  }
                >
                  Chỉ bữa tối cả tuần
                </button>
              </div>
              <div className="quiz-calendar-row quiz-calendar-heading">
                <span>Ngày nấu</span>
                <span>Trưa</span>
                <span>Tối</span>
              </div>
              {[
                ...new Set(
                  initialProfile(undefined, days).slots.map((s) => s.day),
                ),
              ].map((day) => (
                <div className="quiz-calendar-row" key={day}>
                  <span>{dateLabel(day)}</span>
                  {(["LUNCH", "DINNER"] as const).map((meal) => {
                    const checked = p.slots.some(
                      (s) => s.day === day && s.meal === meal,
                    );
                    return (
                      <label
                        className={
                          "quiz-calendar-choice " + (checked ? "selected" : "")
                        }
                        key={meal}
                      >
                        <input
                          type="checkbox"
                          aria-label={
                            dateLabel(day) +
                            " " +
                            (meal === "LUNCH" ? "trưa" : "tối")
                          }
                          checked={checked}
                          onChange={() =>
                            update(
                              "slots",
                              checked
                                ? p.slots.filter(
                                    (s) => !(s.day === day && s.meal === meal),
                                  )
                                : [...p.slots, { day, meal }],
                            )
                          }
                        />
                        <span aria-hidden="true">
                          {checked ? <Check /> : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ))}
              <p className="quiz-calendar-total">
                {dayCount} ngày · {p.slots.length} bữa · {p.servings} người
              </p>
              <p className="quiz-small">
                Hiện phục vụ trưa trưa và tối tối. Có thể ghép ca
                tại checkout. Phí giao demo 15.000 ₫ / lượt.
              </p>
            </div>
          )}
          {q.kind === "review" && (
            <div className="quiz-review">
              {p.targetWeight !== undefined && (
                <div className="quiz-weight-goal">
                  <p>Hướng thay đổi bạn mong muốn</p>
                  <svg
                    viewBox="0 0 480 170"
                    role="img"
                    aria-label={
                      "Hiện tại " +
                      p.weight +
                      " kg, mục tiêu tự chọn " +
                      p.targetWeight +
                      " kg, không dự báo thời gian"
                    }
                  >
                    <path
                      className="quiz-chart-grid"
                      d="M20 25H460M20 85H460M20 145H460"
                    />
                    <path
                      className="quiz-chart-line"
                      d={
                        p.targetWeight < p.weight
                          ? "M40 35 C260 35 260 130 440 130"
                          : p.targetWeight > p.weight
                            ? "M40 130 C260 130 260 35 440 35"
                            : "M40 85H440"
                      }
                    />
                    <circle
                      cx="40"
                      cy={
                        p.targetWeight < p.weight
                          ? 35
                          : p.targetWeight > p.weight
                            ? 130
                            : 85
                      }
                      r="8"
                    />
                    <circle
                      cx="440"
                      cy={
                        p.targetWeight < p.weight
                          ? 130
                          : p.targetWeight > p.weight
                            ? 35
                            : 85
                      }
                      r="8"
                    />
                  </svg>
                  <div>
                    <strong>Hiện tại {p.weight} kg</strong>
                    <strong>Mong muốn {p.targetWeight} kg</strong>
                  </div>
                  <small>
                    Minh họa mục tiêu bạn nhập, không dự báo kết quả hay thời
                    gian.
                  </small>
                </div>
              )}
              <div className="quiz-energy">
                <span>Năng lượng tham chiếu mỗi ngày</span>
                <strong>
                  {energy.goalCalories} <small>kcal</small>
                </strong>
                <details className="quiz-energy-detail">
                  <summary>Cách tính năng lượng ước tính</summary>
                  <p>
                    Ước tính · BMR {energy.bmr} · TDEE {energy.tdee}
                  </p>
                  <p>
                    Mỗi bữa trưa/tối khoảng {target} kcal / phần (
                    {Math.round(mealEnergyShare(p) * 100)}%). Thực tế còn phụ
                    thuộc khẩu phần được bếp duyệt.
                  </p>
                </details>
              </div>
              <dl className="quiz-summary">
                <div>
                  <dt>Kiểu ăn</dt>
                  <dd>{dietNames[p.diet || "TRADITIONAL"]}</dd>
                </div>
                <div>
                  <dt>Cần tránh</dt>
                  <dd>{p.avoid.join(", ") || "Không chọn"}</dd>
                </div>
                <div>
                  <dt>Thời gian nấu</dt>
                  <dd>Tối đa {p.minutes} phút</dd>
                </div>
                <div>
                  <dt>Lịch đã chọn</dt>
                  <dd>
                    {dayCount} ngày · {p.slots.length} bữa
                    <button
                      type="button"
                      onClick={() => editQuestion("schedule")}
                    >
                      Chỉnh
                    </button>
                  </dd>
                </div>
                <div>
                  <dt>Số người</dt>
                  <dd>{p.servings}</dd>
                </div>
                <div>
                  <dt>Ngân sách kit</dt>
                  <dd>
                    {currency(p.budget)}
                    <button type="button" onClick={() => editQuestion("setup")}>
                      Chỉnh
                    </button>
                  </dd>
                </div>
              </dl>
              <details className="quiz-answer-summary">
                <summary>Xem và chỉnh các câu trả lời</summary>
                <p className="quiz-small">
                  Vóc dáng và trải nghiệm là tự nhận xét của bạn; chúng không
                  được dùng để suy đoán bệnh lý hay giảm năng lượng.
                </p>
                <dl className="quiz-summary">
                  {quizQuestions
                    .filter(
                      (question) =>
                        p.survey?.answers[question.id] !== undefined,
                    )
                    .map((question) => {
                      const value = p.survey!.answers[question.id];
                      const values = Array.isArray(value)
                        ? value
                        : [String(value)];
                      return (
                        <div key={question.id}>
                          <dt>{question.title}</dt>
                          <dd>
                            {values
                              .map(
                                (v) =>
                                  question.options?.find((o) => o.value === v)
                                    ?.label || v,
                              )
                              .join(", ")}
                            <button
                              type="button"
                              aria-label={"Chỉnh câu " + question.title}
                              onClick={() => editQuestion(question.id)}
                            >
                              Chỉnh
                            </button>
                          </dd>
                        </div>
                      );
                    })}
                </dl>
              </details>
              {quizPlanNotes(p).length > 0 && (
                <details className="quiz-feedback quiz-review-habits">
                  <summary>Gợi ý theo thói quen của bạn</summary>
                  <ul>
                    {quizPlanNotes(p).map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="quiz-entitlement">
                <strong>
                  {!balance?.free_plan_used
                    ? "Lần tạo đầu tiên miễn phí"
                    : hasQuota
                      ? "Lần tạo này dùng 1 lượt tạo tuần"
                      : "Bạn cần nạp thêm lượt tạo tuần"}
                </strong>
                <p>
                  {!balance?.free_plan_used
                    ? "1 thực đơn cho tối đa 7 ngày. Tạo lại hoặc đổi món sau đó dùng lượt nạp từ mã."
                    : balance.plan_credits +
                      " lượt tạo tuần · " +
                      balance.swap_credits +
                      " lượt đổi món còn lại."}
                </p>
                <p>Chỉ trừ lượt khi tạo thành công.</p>
                {!user && (
                  <div style={{ marginTop: 12 }}>
                    <p>
                      Vui lòng đăng nhập hoặc đăng ký tài khoản để nhận thực đơn
                      miễn phí (câu trả lời khảo sát sẽ được giữ nguyên).
                    </p>
                    <button
                      type="button"
                      className="quiz-next"
                      disabled={busy}
                      onClick={() => void navigateWithDraft("auth")}
                    >
                      {busy ? "Đang chuyển hướng…" : "Đăng nhập ngay"}
                    </button>
                  </div>
                )}
              </div>
              <label className="quiz-save-profile">
                <input
                  type="checkbox"
                  checked={p.save}
                  onChange={(e) => update("save", e.target.checked)}
                />
                <span>Lưu hồ sơ cho lần sau</span>
              </label>
              <details className="quiz-privacy">
                <summary>Dữ liệu của bạn được dùng thế nào?</summary>
                <p className="quiz-small">
                  Không chọn lưu: số đo và các câu tự nhận xét không được chép
                  vào thực đơn. Câu trả lời đang điền được giữ tạm trong phiên
                  trình duyệt; draft đăng nhập/nạp lượt có hạn truy cập 2 giờ.
                </p>
              </details>
              <p className="quiz-small">
                {aiConfigured
                  ? "Chọn từ công thức bếp đã duyệt. "
                  : "Gợi ý theo tiêu chí (AI chưa cấu hình). "}
                Kit trưa/tối. Thanh toán mô phỏng, không thu tiền thật.
              </p>
              <button
                type="button"
                className="quiz-text-button"
                onClick={() => {
                  setReturnAfterEdit(false);
                  move(0);
                }}
              >
                Xem lại từ câu đầu
              </button>
            </div>
          )}
          {error && (
            <div className="quiz-error" role="alert">
              {error}
            </div>
          )}
          <div className="quiz-actions">
            <button
              className="quiz-next"
              type="submit"
              disabled={
                busy ||
                (!questionReady &&
                  !error &&
                  ["single", "multi"].includes(q.kind))
              }
            >
              {busy
                ? "Đang xử lý…"
                : q.kind === "review"
                  ? !hasQuota
                    ? "Nạp lượt & giữ khảo sát"
                    : !user
                      ? "Đăng nhập & tạo thực đơn"
                      : !balance?.free_plan_used
                        ? "Tạo thực đơn miễn phí"
                        : "Tạo thực đơn tuần"
                  : q.id === "dishTypes"
                    ? "Lưu sở thích"
                    : "Tiếp tục"}
            </button>
            {q.optional && (
              <button
                type="button"
                className="quiz-skip"
                onClick={() => {
                  if (q.id === "targetWeight")
                    update("targetWeight", undefined);
                  if (q.id === "dislikes") update("dislikes", []);
                  const answers = { ...p.survey!.answers };
                  delete answers[q.id];
                  update("survey", { ...p.survey!, answers });
                  advance();
                }}
              >
                Bỏ qua câu này
              </button>
            )}
            <p className="quiz-step-count">
              Câu {step + 1} / {quizQuestions.length}
              {hydrated && storageAvailable
                ? " · Đã giữ câu trả lời trong phiên này"
                : ""}
            </p>
          </div>
          {q.id === "sex" && (
            <p className="quiz-small quiz-intro-note">
              Thông tin giúp ước tính năng lượng và chọn món phù hợp. Bạn được
              xem lại toàn bộ trước khi tạo thực đơn. Không có phí khi trả lời
              khảo sát.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
