"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  currency,
  dateLabel,
  energyEstimate,
  normalizePlannerText,
} from "@/lib/domain";
import {
  allergyNames,
  packPlannerDays,
  lastPlannerStep,
  mealNames,
  plannerAnswersSchema,
  plannerProfile,
  weeklyPlannerSteps as plannerSteps,
  weeklyPlannerValidation,
  weeklyPlannerSlots,
  restoreWeeklySchedule,
  restorePlannerAnswers,
  type PlannerPackChoice,
  type PlannerAnswers,
} from "@/lib/planner-questionnaire";
import { toggleQuizValue } from "@/lib/quiz";
import type { Profile, Session, Wallet } from "@/lib/types";
import { profileSchema } from "@/lib/validation";
import { api, APointLoader, Drawer, errorText } from "./ui";
import AuthForm from "./AuthForm";
import DishImage from "./DishImage";

type Option<T extends string = string> = {
  value: T;
  label: string;
  icon?: string;
  detail?: string;
};

const quizStoragePrefix = "mealprep:quiz:v3:";
const mealChoices = ["LUNCH", "DINNER"] as const;
const goals = [
  { value: "BALANCED", label: "Ăn uống cân bằng", icon: "balance" },
  { value: "MAINTAIN", label: "Duy trì cân nặng", icon: "monitor_weight" },
  { value: "LOSE", label: "Giảm cân", icon: "trending_down" },
  { value: "GAIN", label: "Tăng cơ", icon: "fitness_center" },
  { value: "HEALTH", label: "Cải thiện sức khỏe", icon: "spa" },
] as const;
const activities = [
  {
    value: "1.2",
    label: "Ít vận động",
    detail: "Ngồi nhiều, ít tập thể dục",
    icon: "person",
  },
  {
    value: "1.375",
    label: "Vận động nhẹ",
    detail: "Đi bộ nhẹ, tập 1–2 buổi/tuần",
    icon: "directions_walk",
  },
  {
    value: "1.55",
    label: "Vận động trung bình",
    detail: "Tập thể thao 3–5 buổi/tuần",
    icon: "directions_run",
  },
  {
    value: "1.725",
    label: "Vận động nhiều",
    detail: "Vận động cường độ cao hằng ngày",
    icon: "bolt",
  },
] as const;
const preparation = [
  { value: "UNDER15", label: "Dưới 15 phút", icon: "bolt" },
  { value: "FROM15", label: "15–30 phút", icon: "schedule" },
  { value: "FROM30", label: "30–45 phút", icon: "skillet" },
  { value: "OVER45", label: "Trên 45 phút", icon: "soup_kitchen" },
] as const;
const sexes = [
  { value: "male", label: "Nam", icon: "male" },
  { value: "female", label: "Nữ", icon: "female" },
  { value: "other", label: "Khác", icon: "person" },
] as const;
const dislikeSuggestions = [
  "Hành tây",
  "Ngò rí",
  "Mướp đắng",
  "Nội tạng",
  "Ớt cay",
  "Nấm",
  "Tỏi",
];
const numberFormat = new Intl.NumberFormat("vi-VN");

function dislikeKey(value: string) {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFC")
    .toLocaleLowerCase("vi");
}

function Icon({ name }: { name: string }) {
  return (
    <span className="quiz-icon" aria-hidden="true">
      {name}
    </span>
  );
}

function Options<T extends string>({
  options,
  active,
  onPick,
  label,
  variant = "cards",
}: {
  options: readonly Option<T>[];
  active?: T | readonly T[];
  onPick: (value: T) => void;
  label: string;
  variant?: "cards" | "pills" | "segments";
}) {
  return (
    <div
      className={`quiz-options quiz-options--${variant}`}
      role="group"
      aria-label={label}
    >
      {options.map(({ value, label: text, icon, detail }) => {
        const selected =
          typeof active === "string"
            ? active === value
            : (active?.includes(value) ?? false);
        return (
          <button
            key={value}
            type="button"
            className="quiz-option"
            aria-pressed={selected}
            onClick={() => onPick(value)}
          >
            {icon && <Icon name={icon} />}
            <span>
              {text}
              {detail && <small>{detail}</small>}
            </span>
            {variant !== "segments" && selected && <Icon name="check" />}
          </button>
        );
      })}
    </div>
  );
}

function labelFor(options: readonly Option[], value?: string) {
  return options.find((option) => option.value === value)?.label ?? "Chưa chọn";
}

export default function MealQuiz({
  initial,
  packs,
  firstDay,
  user,
  balance,
  resume = false,
  aiConfigured = false,
}: {
  initial?: Profile;
  packs: PlannerPackChoice[];
  firstDay: string;
  user: Session["user"];
  balance?: Wallet;
  resume?: boolean;
  aiConfigured?: boolean;
}) {
  const router = useRouter();
  const storageKey = quizStoragePrefix + (user?.id ?? "guest");
  const customer = user?.role === "CUSTOMER" ? user : null;
  const [answers, setAnswers] = useState(() =>
    restoreWeeklySchedule(restorePlannerAnswers(initial), packs, firstDay),
  );
  const selectedPack = packs.find((pack) => pack.id === answers.weeklyPackId);
  const schedule = selectedPack ? packPlannerDays(selectedPack, firstDay) : [];
  const selectedSlots = weeklyPlannerSlots(answers);
  const selectedDays = [...new Set(selectedSlots.map((slot) => slot.day))];
  const numberOfDays = selectedDays.length;
  const initialOptions = useRef({ packs, firstDay });
  const [step, setStep] = useState(() => {
    if (!resume) return 0;
    const saved = restoreWeeklySchedule(
      restorePlannerAnswers(initial),
      packs,
      firstDay,
    );
    const incomplete = plannerSteps.findIndex((_, index) =>
      weeklyPlannerValidation(index, saved, packs, firstDay),
    );
    return incomplete < 0 ? lastPlannerStep : incomplete;
  });
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [authRefreshing, refreshAuth] = useTransition();
  const busy = creatingPlan || authRefreshing;
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [review, setReview] = useState(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const [ingredient, setIngredient] = useState("");
  const [ingredientError, setIngredientError] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const heading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const signedInUser = useRef<string | null>(null);

  useEffect(() => {
    if (!resume && signedInUser.current !== user?.id) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
        const parsed = plannerAnswersSchema.safeParse(saved?.answers);
        if (
          parsed.success &&
          Number.isInteger(saved.step) &&
          saved.step >= 0 &&
          saved.step <= lastPlannerStep
        ) {
          const restored = restoreWeeklySchedule(
            parsed.data,
            initialOptions.current.packs,
            initialOptions.current.firstDay,
          );
          const incomplete = plannerSteps.findIndex(
            (_, index) =>
              index < saved.step &&
              weeklyPlannerValidation(
                index,
                restored,
                initialOptions.current.packs,
                initialOptions.current.firstDay,
              ),
          );
          setAnswers(restored);
          setStep(incomplete < 0 ? saved.step : incomplete);
          if (
            typeof saved.requestId === "string" &&
            restored.selectedSlots?.length === parsed.data.selectedSlots?.length
          )
            setRequestId(saved.requestId);
        } else {
          const oldKey = `mealprep:quiz:v2:${user?.id ?? "guest"}`;
          const previous = JSON.parse(sessionStorage.getItem(oldKey) ?? "null");
          const old = profileSchema.safeParse(previous?.profile);
          if (old.success) setAnswers(restorePlannerAnswers(old.data));
        }
      } catch {
        // The form still works when browser storage is disabled.
      }
    }
    setHydrated(true);
  }, [resume, storageKey, user?.id]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ answers, step, requestId }),
      );
    } catch {
      // Browser storage is optional.
    }
  }, [answers, hydrated, requestId, step, storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step, review, hydrated]);

  function update(patch: Partial<PlannerAnswers>) {
    setAnswers((current) => ({ ...current, ...patch }));
    setRequestId(crypto.randomUUID());
    setTouched(true);
    setError("");
  }

  function move(index: number, showReview = false) {
    setStep(index);
    setTouched(false);
    setError("");
    setReview(showReview);
  }

  function addDislike(value: string) {
    const text = value.trim().replace(/\s+/g, " ");
    const key = dislikeKey(text);
    if (!normalizePlannerText(text)) return false;
    if (answers.dislikes.some((item) => dislikeKey(item) === key)) {
      setIngredientError("Nguyên liệu này đã có trong danh sách.");
      return false;
    }
    if (answers.dislikes.length >= 8) {
      setIngredientError("Bạn có thể chọn tối đa 8 nguyên liệu cần tránh.");
      return false;
    }
    update({ dislikes: [...answers.dislikes, text] });
    setIngredientError("");
    return true;
  }

  function toggleDislike(value: string) {
    const key = dislikeKey(value);
    if (answers.dislikes.some((item) => dislikeKey(item) === key)) {
      update({
        dislikes: answers.dislikes.filter((item) => dislikeKey(item) !== key),
      });
      setIngredientError("");
    } else addDislike(value);
  }

  const hasQuota =
    !balance ||
    balance.unlimited ||
    !balance.free_plan_used ||
    balance.plan_credits > 0;
  const issue = weeklyPlannerValidation(step, answers, packs, firstDay);
  const question = plannerSteps[step];

  function continueAfterAuth(account: NonNullable<Session["user"]>) {
    signedInUser.current = account.id;
    try {
      sessionStorage.setItem(
        quizStoragePrefix + account.id,
        JSON.stringify({ answers, step, requestId }),
      );
    } catch {
      // The quiz also keeps the answers in memory during the refresh.
    }
    setAuthMode(null);
    refreshAuth(() => router.refresh());
  }

  async function submit() {
    if (submitting.current || busy || authMode || issue) return;
    if (returnToReview) {
      setReturnToReview(false);
      move(lastPlannerStep, true);
      return;
    }
    if (step !== lastPlannerStep) {
      move(step + 1);
      return;
    }
    const invalid = plannerSteps.findIndex((_, index) =>
      weeklyPlannerValidation(index, answers, packs, firstDay),
    );
    if (invalid >= 0) {
      move(invalid);
      setTouched(true);
      return;
    }
    const result = profileSchema.safeParse(
      plannerProfile(answers, selectedDays, initial),
    );
    if (!result.success) {
      setError(
        "Có thông tin chưa hợp lệ. Bạn có thể kiểm tra lại câu trả lời trước khi tạo thực đơn.",
      );
      return;
    }
    if (!customer) {
      setError("");
      setAuthMode("login");
      return;
    }
    submitting.current = true;
    setCreatingPlan(true);
    setError("");
    try {
      if (!hasQuota) {
        const draft = await api("planner/profile-draft", result.data);
        const returnTo = encodeURIComponent(`/planner?input=${draft.id}`);
        window.location.assign(`/credits?returnTo=${returnTo}`);
        return;
      }
      const plan = await api("ai/plans", { ...result.data, requestId });
      try {
        sessionStorage.removeItem(storageKey);
        sessionStorage.removeItem(quizStoragePrefix + "guest");
        sessionStorage.removeItem("mealprep:quiz:v2:guest");
        sessionStorage.removeItem(`mealprep:quiz:v2:${customer.id}`);
      } catch {
        // Storage is unrelated to the saved plan.
      }
      window.location.assign(`/plan/${plan.id}`);
    } catch (err) {
      setError(errorText(err));
      setCreatingPlan(false);
      submitting.current = false;
    }
  }

  const numberFields = [
    {
      id: "age",
      label: "Tuổi",
      suffix: "tuổi",
      min: 18,
      max: 80,
      increment: 1,
    },
    {
      id: "height",
      label: "Chiều cao",
      suffix: "cm",
      min: 120,
      max: 220,
      increment: "any",
    },
    {
      id: "weight",
      label: "Cân nặng",
      suffix: "kg",
      min: 35,
      max: 200,
      increment: "any",
    },
  ] as const;

  function renderQuestion() {
    switch (question.id) {
      case "personal": {
        const bmr = !issue
          ? energyEstimate({
              age: Number(answers.age),
              height: Number(answers.height),
              weight: Number(answers.weight),
              sex: answers.sex!,
              activity: 1.2,
              goal: "healthy",
            }).bmr
          : null;
        return (
          <div className="quiz-fields">
            <fieldset>
              <legend>Giới tính</legend>
              <Options
                options={sexes}
                active={answers.sex}
                variant="segments"
                label="Giới tính"
                onPick={(sex) => update({ sex })}
              />
            </fieldset>
            <div className="quiz-measurements">
              {numberFields.map(
                ({ id, label, suffix, min, max, increment }) => (
                  <label key={id}>
                    <span className="quiz-label">{label}</span>
                    <span className="quiz-input-unit">
                      <input
                        aria-label={label}
                        aria-describedby={`quiz-unit-${id}`}
                        type="number"
                        min={min}
                        max={max}
                        step={increment}
                        inputMode={id === "age" ? "numeric" : "decimal"}
                        value={answers[id] ?? ""}
                        onChange={(event) =>
                          update({ [id]: event.target.value })
                        }
                      />
                      <span id={`quiz-unit-${id}`}>{suffix}</span>
                    </span>
                  </label>
                ),
              )}
            </div>
            {bmr !== null && (
              <div className="quiz-summary-line">
                <span>Chỉ số BMR cơ bản (tham khảo)</span>
                <strong>{numberFormat.format(bmr)} kcal/ngày</strong>
              </div>
            )}
          </div>
        );
      }
      case "goal":
        return (
          <Options
            options={goals}
            active={answers.goal}
            label={question.group}
            onPick={(goal) => update({ goal })}
          />
        );
      case "activity":
        return (
          <Options
            options={activities}
            active={answers.activity}
            label={question.group}
            onPick={(activity) => update({ activity })}
          />
        );
      case "diet":
        return packs.length ? (
          <div
            className="quiz-pack-options"
            role="group"
            aria-label="Gói ăn theo tuần"
          >
            {packs.map((pack) => (
              <button
                key={pack.id}
                className="quiz-option quiz-pack-option"
                type="button"
                aria-pressed={answers.weeklyPackId === pack.id}
                disabled={!packPlannerDays(pack, firstDay).length}
                onClick={() => {
                  if (pack.id !== answers.weeklyPackId)
                    update({ weeklyPackId: pack.id, selectedSlots: [] });
                }}
              >
                <DishImage
                  candidates={pack.image ? [pack.image] : []}
                  alt=""
                  loading="eager"
                />
                <span>
                  {pack.name}
                  <small>{pack.description}</small>
                </span>
                {answers.weeklyPackId === pack.id && <Icon name="check" />}
              </button>
            ))}
          </div>
        ) : (
          <p className="quiz-hint">
            Tuần này chưa có gói ăn được công bố.{" "}
            <Link href="/weekly-packs">Xem gói theo tuần</Link>.
          </p>
        );
      case "allergies":
        return (
          <div className="quiz-fields">
            <Options
              options={(
                Object.keys(allergyNames) as (keyof typeof allergyNames)[]
              ).map((value) => ({ value, label: allergyNames[value] }))}
              active={answers.allergies}
              label={question.group}
              variant="pills"
              onPick={(value) =>
                update({
                  allergies: toggleQuizValue(
                    answers.allergies,
                    value,
                  ) as PlannerAnswers["allergies"],
                })
              }
            />
            {answers.allergies.includes("OTHER") && (
              <label>
                <span className="quiz-label">Thực phẩm gây dị ứng khác</span>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="Ví dụ: mè, mù tạt"
                  value={answers.otherAllergies}
                  onChange={(event) =>
                    update({ otherAllergies: event.target.value })
                  }
                />
                <small>Ngăn cách từng loại bằng dấu phẩy.</small>
              </label>
            )}
          </div>
        );
      case "dislikes":
        return (
          <div className="quiz-fields">
            <div className="quiz-custom-input">
              <label>
                <span className="quiz-label">Thêm nguyên liệu</span>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Nhập tên nguyên liệu khác…"
                  value={ingredient}
                  onChange={(event) => {
                    setIngredient(event.target.value);
                    setIngredientError("");
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      if (addDislike(ingredient)) setIngredient("");
                    }
                  }}
                />
              </label>
              <button
                type="button"
                className="quiz-secondary"
                disabled={busy || !ingredient.trim()}
                onClick={() => {
                  if (addDislike(ingredient)) setIngredient("");
                }}
              >
                <Icon name="add" /> Thêm
              </button>
            </div>
            {ingredientError && (
              <p className="quiz-error" role="alert">
                {ingredientError}
              </p>
            )}
            {answers.dislikes.length > 0 && (
              <ul className="quiz-tags" aria-label="Nguyên liệu đang tránh">
                {answers.dislikes.map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      onClick={() => toggleDislike(item)}
                      aria-label={`Bỏ ${item}`}
                    >
                      {item}
                      <Icon name="close" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <fieldset>
              <legend>Nguyên liệu gợi ý</legend>
              <Options
                options={dislikeSuggestions.map((value) => ({
                  value,
                  label: value,
                }))}
                active={dislikeSuggestions.filter((value) =>
                  answers.dislikes.some(
                    (item) => dislikeKey(item) === dislikeKey(value),
                  ),
                )}
                label="Nguyên liệu gợi ý"
                variant="pills"
                onPick={toggleDislike}
              />
            </fieldset>
            <p className="quiz-hint">Bạn có thể để trống và tiếp tục.</p>
          </div>
        );
      case "meals": {
        const current = answers.selectedSlots ?? [];
        const allSlots = schedule.flatMap((day) =>
          mealChoices.map((meal) => day + "-" + meal),
        );
        const allSelected = allSlots.every((slot) => current.includes(slot));
        return (
          <div className="quiz-fields">
            {allSlots.length > 0 && (
              <button
                type="button"
                className="quiz-secondary quiz-day-select-all"
                onClick={() =>
                  update({ selectedSlots: allSelected ? [] : allSlots })
                }
              >
                {allSelected ? "Bỏ chọn hết" : "Chọn hết"}
              </button>
            )}
            <div className="quiz-day-list">
              {schedule.map((day) => (
                <fieldset key={day} className="quiz-day-row">
                  <legend>{dateLabel(day)}</legend>
                  <div>
                    {mealChoices.map((meal) => {
                      const key = day + "-" + meal;
                      return (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={current.includes(key)}
                            onChange={() =>
                              update({
                                selectedSlots: current.includes(key)
                                  ? current.filter((slot) => slot !== key)
                                  : [...current, key],
                              })
                            }
                          />
                          {mealNames[meal]}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
            <p className="quiz-hint">
              Mỗi bữa trưa hoặc tối chiếm khoảng 35% mục tiêu năng lượng cả
              ngày.
            </p>
          </div>
        );
      }
      case "time":
        return (
          <Options
            options={preparation}
            active={answers.time}
            label={question.group}
            onPick={(time) => update({ time })}
          />
        );
      case "budget": {
        const quick =
          answers.budgetUnit === "DAY"
            ? [100000, 150000, 200000, 300000]
            : [700000, 1050000, 1400000, 2100000];
        return (
          <div className="quiz-fields">
            <fieldset>
              <legend>Đơn vị tính</legend>
              <Options
                options={
                  [
                    { value: "DAY", label: "VNĐ/ngày" },
                    { value: "WEEK", label: "VNĐ/tuần" },
                  ] as const
                }
                active={answers.budgetUnit}
                variant="segments"
                label="Đơn vị tính"
                onPick={(budgetUnit) => {
                  if (budgetUnit === answers.budgetUnit) return;
                  const amount = Number(answers.amount);
                  update({
                    budgetUnit,
                    amount: answers.amount
                      ? String(
                          budgetUnit === "WEEK"
                            ? amount * Math.max(1, numberOfDays)
                            : Math.round(amount / Math.max(1, numberOfDays)),
                        )
                      : "",
                  });
                }}
              />
            </fieldset>
            <label>
              <span className="quiz-label">Số tiền ngân sách</span>
              <span className="quiz-input-unit">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="150.000"
                  value={
                    answers.amount
                      ? numberFormat.format(Number(answers.amount))
                      : ""
                  }
                  onChange={(event) =>
                    update({
                      amount: event.target.value.replace(/\D/g, "").slice(0, 9),
                    })
                  }
                />
                <span aria-hidden="true">₫</span>
              </span>
            </label>
            <Options
              options={quick.map((amount) => ({
                value: String(amount),
                label: currency(amount),
              }))}
              active={answers.amount}
              label="Ngân sách gợi ý"
              variant="pills"
              onPick={(amount) => update({ amount })}
            />
            <p className="quiz-hint">
              {answers.budgetUnit === "DAY"
                ? "Giới hạn tiền món áp dụng cho mỗi ngày đã chọn."
                : `Giới hạn tiền món áp dụng cho cả lịch ${numberOfDays} ngày đã chọn.`}{" "}
              Phí giao tính riêng.
            </p>
          </div>
        );
      }
      case "skill":
        return (
          <Options
            options={
              [
                { value: "1", label: "1 phần" },
                { value: "2", label: "2 phần" },
              ] as const
            }
            active={answers.servings}
            label={question.group}
            onPick={(servings) => update({ servings })}
          />
        );
    }
  }

  const reviewAnswers = [
    `${labelFor(sexes, answers.sex)}, ${answers.age || "–"} tuổi, ${answers.height || "–"} cm, ${answers.weight || "–"} kg`,
    labelFor(goals, answers.goal),
    labelFor(activities, answers.activity),
    selectedPack?.name ?? "Chưa chọn gói",
    answers.allergies
      .map((value) =>
        value === "OTHER" ? answers.otherAllergies : allergyNames[value],
      )
      .join(", ") || "Chưa chọn",
    answers.dislikes.join(", ") || "Không có nguyên liệu cần tránh",
    selectedDays
      .map(
        (day) =>
          dateLabel(day) +
          " · " +
          selectedSlots
            .filter((slot) => slot.day === day)
            .map((slot) => mealNames[slot.meal])
            .join(", "),
      )
      .join(" / ") || "Chưa chọn bữa",
    labelFor(preparation, answers.time),
    answers.amount
      ? `${currency(Number(answers.amount))}/${answers.budgetUnit === "DAY" ? "ngày" : "tuần"}`
      : "Chưa nhập",
    answers.servings ? `${answers.servings} phần/bữa` : "Chưa chọn",
  ];

  return (
    <div className="quiz-shell">
      <div className="quiz-progress">
        <div className="quiz-progress-meta">
          <div className="quiz-step-label">
            <span className="quiz-counter">
              {String(step + 1).padStart(2, "0")} / 10
            </span>
            <span className="quiz-group">{question.group}</span>
          </div>
          <Link className="quiz-exit" href="/">
            <Icon name="close" />
            Thoát khảo sát
          </Link>
        </div>
        <progress
          className="quiz-progress-bar"
          value={step + 1}
          max={plannerSteps.length}
          aria-label="Tiến độ khảo sát"
        />
      </div>

      <form
        className="quiz-panel"
        data-question={review ? "review" : question.id}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <header className="quiz-panel-head">
          <h1 ref={heading} tabIndex={-1}>
            {review ? "Xem lại câu trả lời" : question.title}
          </h1>
          {!review && (
            <p className="quiz-helper">
              <Icon name="info" />
              {question.help}
            </p>
          )}
        </header>

        {review ? (
          <dl className="quiz-review-list">
            {plannerSteps.map(({ id, group }, index) => (
              <div key={id}>
                <dt>{group}</dt>
                <dd>{reviewAnswers[index]}</dd>
                <button
                  type="button"
                  className="quiz-text-button"
                  aria-label={`Chỉnh ${group}`}
                  onClick={() => {
                    setReturnToReview(true);
                    move(index);
                  }}
                >
                  Chỉnh
                </button>
              </div>
            ))}
          </dl>
        ) : (
          <fieldset className="quiz-question" disabled={!hydrated || busy}>
            {renderQuestion()}
          </fieldset>
        )}

        {(error || (touched && issue)) && (
          <p className="quiz-error" role="alert">
            {error || issue}
          </p>
        )}

        {step === lastPlannerStep && !review && (
          <div className="quiz-final-note">
            <button
              type="button"
              className="quiz-text-button"
              disabled={busy}
              onClick={() => setReview(true)}
            >
              Xem lại câu trả lời
            </button>
            <label className="quiz-save">
              <input
                type="checkbox"
                checked={answers.saveProfile}
                disabled={busy}
                onChange={(event) =>
                  update({ saveProfile: event.target.checked })
                }
              />
              <span>Lưu hồ sơ cho lần sau</span>
            </label>
            <p>
              {!customer
                ? "Đăng nhập để tạo thực đơn. Câu trả lời sẽ được giữ."
                : !hasQuota
                  ? "Bạn cần nạp lượt để tạo thực đơn. Câu trả lời sẽ được giữ."
                  : balance?.unlimited
                    ? "Tài khoản demo được tạo thực đơn không giới hạn lượt."
                    : !balance?.free_plan_used
                      ? "Lần tạo thực đơn đầu tiên miễn phí."
                      : "Mỗi thực đơn tạo thành công dùng 1 lượt."}
            </p>
            {!aiConfigured && (
              <p>Thực đơn sẽ được gợi ý theo tiêu chí bạn đã chọn.</p>
            )}
          </div>
        )}

        <div className="quiz-actions">
          {review ? (
            <button
              type="button"
              className="quiz-secondary"
              onClick={() => setReview(false)}
            >
              <Icon name="arrow_back" />
              Quay lại bước 10
            </button>
          ) : step > 0 ? (
            <button
              type="button"
              className="quiz-secondary"
              disabled={busy}
              onClick={() => {
                if (returnToReview) {
                  setReturnToReview(false);
                  move(lastPlannerStep, true);
                } else move(step - 1);
              }}
            >
              <Icon name="arrow_back" />
              Quay lại
            </button>
          ) : (
            <Link href="/" className="quiz-secondary">
              <Icon name="arrow_back" />
              Quay lại
            </Link>
          )}
          {!review && (
            <button
              type="submit"
              className="quiz-next"
              disabled={!hydrated || busy || !!issue}
            >
              {busy
                ? "Đang xử lý…"
                : returnToReview
                  ? "Lưu câu trả lời"
                  : step === lastPlannerStep
                    ? "Tạo thực đơn gợi ý"
                    : "Tiếp tục"}
              {!busy && <Icon name="arrow_forward" />}
            </button>
          )}
        </div>
      </form>
      {authMode && (
        <Drawer
          title="Đăng nhập để tạo thực đơn"
          className="quiz-auth-dialog"
          onClose={() => setAuthMode(null)}
        >
          <p>
            {user?.role === "KITCHEN"
              ? "Hãy đăng nhập hoặc đăng ký tài khoản khách hàng để tiếp tục."
              : "Đăng nhập hoặc đăng ký để tiếp tục với các câu trả lời của bạn."}
          </p>
          <AuthForm
            mode={authMode}
            onModeChange={setAuthMode}
            onAuthenticated={continueAfterAuth}
            customerOnly
          />
          <button
            type="button"
            className="quiz-text-button"
            onClick={() => setAuthMode(null)}
          >
            Quay lại bộ câu hỏi
          </button>
        </Drawer>
      )}
      {busy && (
        <APointLoader
          size="lg"
          tone="green"
          overlay
          label="Đang tạo thực đơn…"
        />
      )}
    </div>
  );
}
