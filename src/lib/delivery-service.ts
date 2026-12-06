import { randomUUID } from "node:crypto";
import type { DB } from "./db";
import { transaction } from "./db";
import { AppError } from "./errors";
import { addDays, dateLabel, mealLabel, today, totals } from "./domain";
import {
  DEMO_DELIVERY_WINDOWS,
  type DeliveryWindowId,
  type GroupedDeliveryLeg,
  type SlotStateView,
  addressFingerprint,
  allowedWindowsForMeal,
  defaultCutoffIso,
  findWindowSpec,
  groupDeliveryLegs,
  isWindowExpired,
  resolveBookableSlot,
  resolveWindow,
  sameDeliveryAddress,
  shiftForWindow,
} from "./delivery-config";
import { addressSchema } from "./validation";
import type { DeliveryAddress, DraftData, Meal, Order, Session } from "./types";
import { ensureDirectDeliverySlots } from "./direct-menu-sales";

export type FlaggedSlot = {
  day: string;
  meal: "LUNCH" | "DINNER";
  reason: string;
};

function rowToAddress(row: Record<string, unknown>): DeliveryAddress {
  const street = String(row.street ?? "");
  return {
    id: String(row.id),
    label: String(row.label ?? "Nhà"),
    name: String(row.recipient_name ?? ""),
    phone: String(row.phone ?? ""),
    district: String(row.district ?? ""),
    street,
    address: street,
    apartment: String(row.apartment ?? ""),
    floor: String(row.floor ?? ""),
    gate: String(row.gate ?? ""),
    note: String(row.note ?? ""),
    preferred_window: row.preferred_window ? String(row.preferred_window) : undefined,
    is_default: Boolean(row.is_default),
  };
}

export async function listCustomerAddresses(
  db: DB,
  userId: string,
): Promise<DeliveryAddress[]> {
  const res = await db.query(
    "SELECT * FROM customer_addresses WHERE user_id=$1 ORDER BY is_default DESC, updated_at DESC, created_at DESC",
    [userId],
  );
  return res.rows.map(rowToAddress);
}

export async function saveCustomerAddress(
  db: DB,
  userId: string,
  raw: unknown,
): Promise<DeliveryAddress> {
  const parsed = addressSchema.parse(raw);
  const existing = parsed.id
    ? (
        await db.query(
          "SELECT id FROM customer_addresses WHERE id=$1 AND user_id=$2",
          [parsed.id, userId],
        )
      ).rows[0]
    : null;
  const count = Number(
    (
      await db.query(
        "SELECT count(*) count FROM customer_addresses WHERE user_id=$1",
        [userId],
      )
    ).rows[0].count,
  );
  const makeDefault = parsed.is_default ?? count === 0;
  if (makeDefault) {
    await db.query(
      "UPDATE customer_addresses SET is_default=false WHERE user_id=$1",
      [userId],
    );
  }
  const id = existing ? existing.id : randomUUID();
  const res = await db.query(
    `INSERT INTO customer_addresses(id,user_id,label,recipient_name,phone,district,street,apartment,floor,gate,note,preferred_window,is_default,updated_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now())
     ON CONFLICT(id) DO UPDATE SET
       label=EXCLUDED.label,
       recipient_name=EXCLUDED.recipient_name,
       phone=EXCLUDED.phone,
       district=EXCLUDED.district,
       street=EXCLUDED.street,
       apartment=EXCLUDED.apartment,
       floor=EXCLUDED.floor,
       gate=EXCLUDED.gate,
       note=EXCLUDED.note,
       preferred_window=EXCLUDED.preferred_window,
       is_default=EXCLUDED.is_default,
       updated_at=now()
     RETURNING *`,
    [
      id,
      userId,
      parsed.label,
      parsed.name,
      parsed.phone,
      parsed.district,
      parsed.street,
      parsed.apartment,
      parsed.floor,
      parsed.gate,
      parsed.note,
      parsed.preferred_window || null,
      makeDefault,
    ],
  );
  return rowToAddress(res.rows[0]);
}

export async function deleteCustomerAddress(
  db: DB,
  userId: string,
  addressId: string,
) {
  const res = await db.query(
    "DELETE FROM customer_addresses WHERE id=$1 AND user_id=$2 RETURNING is_default",
    [addressId, userId],
  );
  if (!res.rowCount)
    throw new AppError("Không tìm thấy địa chỉ trong sổ của bạn.", 404);
  if (res.rows[0].is_default) {
    await db.query(
      "UPDATE customer_addresses SET is_default=true WHERE id=(SELECT id FROM customer_addresses WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 1)",
      [userId],
    );
  }
}

export async function getDeliverySlotStates(
  db: DB,
  days: string[],
  nowMs = Date.now(),
): Promise<SlotStateView[]> {
  const uniqueDays = [...new Set(days.filter(Boolean))].sort();
  if (!uniqueDays.length) return [];
  const [slotRowsRes, shiftRowsRes] = await Promise.all([
    db.query(
      "SELECT * FROM delivery_time_slots WHERE day=ANY($1::text[])",
      [uniqueDays],
    ),
    db.query(
      "SELECT day, shift, capacity, booked, cutoff_at FROM delivery_shifts WHERE day=ANY($1::text[])",
      [uniqueDays],
    ),
  ]);
  const slotMap = new Map<
    string,
    {
      capacity: number;
      booked: number;
      cutoff_at?: string | null;
      disabled?: boolean;
    }
  >();
  for (const r of slotRowsRes.rows) {
    slotMap.set(`${r.day}|${r.delivery_window}`, {
      capacity: Number(r.capacity),
      booked: Number(r.booked),
      cutoff_at: r.cutoff_at ? new Date(r.cutoff_at).toISOString() : null,
      disabled: Boolean(r.disabled),
    });
  }
  const shiftMap = new Map<
    string,
    { capacity: number; booked: number; cutoff_at?: string | null }
  >();
  for (const r of shiftRowsRes.rows) {
    shiftMap.set(`${r.day}|${r.shift}`, {
      capacity: Number(r.capacity),
      booked: Number(r.booked),
      cutoff_at: r.cutoff_at ? new Date(r.cutoff_at).toISOString() : null,
    });
  }

  const result: SlotStateView[] = [];
  const currentDay = today();
  for (const day of uniqueDays) {
    for (const spec of DEMO_DELIVERY_WINDOWS) {
      const row = slotMap.get(`${day}|${spec.id}`);
      const shiftRow = shiftMap.get(`${day}|${spec.shift}`);
      const capacity = row?.capacity ?? spec.defaultCapacity;
      const booked = row?.booked ?? 0;
      const cutoffAt =
        row?.cutoff_at ??
        defaultCutoffIso(day, spec.id);
      const shiftExpired = shiftRow?.cutoff_at
        ? nowMs >= new Date(shiftRow.cutoff_at).getTime()
        : false;
      const expired =
        day < currentDay ||
        shiftExpired ||
        isWindowExpired(day, spec.id, cutoffAt, nowMs);
      const full =
        Boolean(row?.disabled) ||
        booked >= capacity ||
        (shiftRow ? shiftRow.booked >= shiftRow.capacity : false);
      const remaining = full ? 0 : Math.max(0, capacity - booked);
      const available = !expired && !full;
      const reason = expired
        ? "Đã hết hạn nhận/đổi khung giờ này"
        : row?.disabled
          ? "Khung giờ tạm đóng"
          : full
            ? "Khung giờ đã hết chỗ"
            : "";
      result.push({
        day,
        deliveryWindow: spec.id,
        label: spec.label,
        shift: spec.shift,
        startTime: spec.startTime,
        endTime: spec.endTime,
        cutoffAt,
        capacity,
        booked,
        remaining,
        expired,
        full,
        available,
        reason,
      });
    }
  }
  return result;
}

export async function assignDefaultWindows(
  db: DB,
  meals: Meal[],
  nowMs = Date.now(),
  preferredWindows?: { lunch?: string | null; evening?: string | null },
  fixedPlanDays = false,
): Promise<Meal[]> {
  const candidates = meals.map((meal) => {
    const fixedDay = fixedPlanDays || meal.originKind === "WEEKLY_PACK";
    const rawDay = fixedDay ? meal.day : meal.deliveryDay || meal.day;
    const allowed = allowedWindowsForMeal(meal.meal);
    const current = findWindowSpec(meal.deliveryWindow);
    const validCurrent =
      current && allowed.some((w) => w.id === current.id) ? current : undefined;
    const userPrefId =
      meal.meal === "LUNCH" ? preferredWindows?.lunch : preferredWindows?.evening;
    const preferredId = validCurrent?.id ?? userPrefId ?? undefined;
    const resolved = resolveBookableSlot(rawDay, meal.meal, preferredId, nowMs);
    if (fixedDay && resolved.day !== rawDay) {
      throw new AppError(`Ngày ${dateLabel(rawDay)} đã hết khung nhận cho món trong gói.`, 409);
    }
    return {
      meal,
      preferredId,
      fixedDay,
      resolved,
    };
  });

  const states = await getDeliverySlotStates(
    db,
    [
      ...new Set(
        candidates.flatMap((c) => c.fixedDay ? [c.resolved.day] : [c.resolved.day, addDays(c.resolved.day, 1)]),
      ),
    ],
    nowMs,
  );

  return candidates.map(({ meal, preferredId, fixedDay, resolved }) => {
    const allowed = allowedWindowsForMeal(meal.meal);
    const matchesPreferred = states.find(
      (s) =>
        s.day === resolved.day &&
        s.deliveryWindow === resolved.deliveryWindow &&
        s.available,
    );
    if (matchesPreferred) {
      return {
        ...meal,
        deliveryDay: resolved.day,
        deliveryWindow: resolved.deliveryWindow,
        shift: resolved.shift,
      };
    }
    const sameDayFallback =
      states.find(
        (s) =>
          s.day === resolved.day &&
          s.shift === resolved.shift &&
          s.available &&
          allowed.some((w) => w.id === s.deliveryWindow),
      ) ??
      (meal.meal === "DINNER"
        ? states.find(
            (s) =>
              s.day === resolved.day &&
              s.shift === "EVENING" &&
              s.available,
          )
        : undefined);
    if (sameDayFallback) {
      return {
        ...meal,
        deliveryDay: resolved.day,
        deliveryWindow: sameDayFallback.deliveryWindow,
        shift: sameDayFallback.shift,
      };
    }
    const resolvedState = states.find(
      (s) =>
        s.day === resolved.day &&
        s.deliveryWindow === resolved.deliveryWindow,
    );
    if (resolvedState?.expired || fixedDay) {
      const openSameDay = states.find(
        (s) =>
          s.day === resolved.day &&
          s.available &&
          allowed.some((w) => w.id === s.deliveryWindow),
      );
      if (openSameDay) {
        return {
          ...meal,
          deliveryDay: resolved.day,
          deliveryWindow: openSameDay.deliveryWindow,
          shift: openSameDay.shift,
        };
      }
      if (fixedDay) {
        throw new AppError(`Ngày ${dateLabel(meal.day)} đã hết khung nhận cho món trong gói.`, 409);
      }
      const nextDaySlot = resolveBookableSlot(
        addDays(resolved.day, 1),
        meal.meal,
        preferredId,
        nowMs,
      );
      return {
        ...meal,
        deliveryDay: nextDaySlot.day,
        deliveryWindow: nextDaySlot.deliveryWindow,
        shift: nextDaySlot.shift,
      };
    }
    return {
      ...meal,
      deliveryDay: resolved.day,
      deliveryWindow: resolved.deliveryWindow,
      shift: resolved.shift,
    };
  });
}

export async function ensureDeliveryTimeSlots(
  db: DB,
  legs: { day: string; deliveryWindow: DeliveryWindowId }[],
) {
  const unique = legs.filter(
    (leg, idx) =>
      legs.findIndex(
        (other) =>
          other.day === leg.day && other.deliveryWindow === leg.deliveryWindow,
      ) === idx,
  );
  if (!unique.length) return;
  const payload = unique.map((leg) => {
    const spec = resolveWindow(leg.deliveryWindow);
    return {
      day: leg.day,
      delivery_window: spec.id,
      shift: spec.shift,
      capacity: spec.defaultCapacity,
      cutoff_at: defaultCutoffIso(leg.day, spec.id),
    };
  });
  await db.query(
    `INSERT INTO delivery_time_slots(day,delivery_window,shift,capacity,cutoff_at)
     SELECT s->>'day', s->>'delivery_window', s->>'shift', (s->>'capacity')::integer, (s->>'cutoff_at')::timestamptz
     FROM jsonb_array_elements($1::jsonb) s
     ON CONFLICT(day,delivery_window) DO NOTHING`,
    [JSON.stringify(payload)],
  );
  await ensureDirectDeliverySlots(
    db,
    payload.map((p) => ({ day: p.day, shift: p.shift })),
  );
}

export async function acquireDeliveryTimeSlots(
  db: DB,
  legs: { day: string; deliveryWindow: DeliveryWindowId }[],
  nowMs = Date.now(),
) {
  if (!legs.length) return;
  await ensureDeliveryTimeSlots(db, legs);
  const counts = new Map<string, { day: string; window: DeliveryWindowId; count: number }>();
  for (const leg of legs) {
    const key = `${leg.day}|${leg.deliveryWindow}`;
    const prev = counts.get(key);
    if (prev) prev.count += 1;
    else counts.set(key, { day: leg.day, window: leg.deliveryWindow, count: 1 });
  }
  const ordered = [...counts.values()].sort(
    (a, b) => a.day.localeCompare(b.day) || a.window.localeCompare(b.window),
  );
  const errors: string[] = [];
  for (const item of ordered) {
    const row = (
      await db.query(
        "SELECT * FROM delivery_time_slots WHERE day=$1 AND delivery_window=$2 FOR UPDATE",
        [item.day, item.window],
      )
    ).rows[0];
    const cutoffIso = row?.cutoff_at
      ? new Date(row.cutoff_at).toISOString()
      : defaultCutoffIso(item.day, item.window);
    if (
      item.day < today() ||
      isWindowExpired(item.day, item.window, cutoffIso, nowMs)
    ) {
      errors.push(
        `${dateLabel(item.day)} (${resolveWindow(item.window).label}): đã hết hạn đặt hoặc đổi giờ.`,
      );
      continue;
    }
    if (row.disabled || Number(row.booked) + item.count > Number(row.capacity)) {
      errors.push(
        `${dateLabel(item.day)} (${resolveWindow(item.window).label}): khung giờ đã hết chỗ.`,
      );
      continue;
    }
    await db.query(
      "UPDATE delivery_time_slots SET booked=booked+$3 WHERE day=$1 AND delivery_window=$2",
      [item.day, item.window, item.count],
    );
  }
  if (errors.length) {
    throw new AppError(errors.join(" "), 409, { failures: errors });
  }
}

export async function releaseDeliveryTimeSlots(
  db: DB,
  legs: { day: string; deliveryWindow: DeliveryWindowId }[],
) {
  if (!legs.length) return;
  const counts = new Map<string, { day: string; window: DeliveryWindowId; count: number }>();
  for (const leg of legs) {
    const key = `${leg.day}|${leg.deliveryWindow}`;
    const prev = counts.get(key);
    if (prev) prev.count += 1;
    else counts.set(key, { day: leg.day, window: leg.deliveryWindow, count: 1 });
  }
  const ordered = [...counts.values()].sort(
    (a, b) => a.day.localeCompare(b.day) || a.window.localeCompare(b.window),
  );
  for (const item of ordered) {
    await db.query(
      "UPDATE delivery_time_slots SET booked=GREATEST(0,booked-$3) WHERE day=$1 AND delivery_window=$2",
      [item.day, item.window, item.count],
    );
  }
}

export async function updateDraftDeliveryPlan(
  db: DB,
  data: DraftData,
  input: {
    defaultAddress?: unknown;
    slotId?: string;
    legKey?: string;
    day?: string;
    meal?: "LUNCH" | "DINNER";
    deliveryWindow?: DeliveryWindowId;
    deliveryAddress?: unknown;
    applyFollowingScope?: "NONE" | "FOLLOWING_LUNCH" | "FOLLOWING_DINNER";
    applyAddressFollowing?: boolean;
    sharedAddress?: unknown;
    mergeDinnerToLunch?: boolean;
    splitDinnerToEvening?: boolean;
  },
  nowMs = Date.now(),
): Promise<{
  data: DraftData;
  flaggedSlots: FlaggedSlot[];
  needsSharedAddress?: {
    day: string;
    targetWindow: DeliveryWindowId;
    candidates: DeliveryAddress[];
  };
}> {
  const next: DraftData = {
    ...data,
    meals: data.meals.map((m) => ({ ...m })),
  };
  const flaggedSlots: FlaggedSlot[] = [];

  if (input.defaultAddress !== undefined) {
    const validated = addressSchema.parse(input.defaultAddress);
    const previousDefault = next.defaultAddress;
    next.defaultAddress = validated;
    for (const m of next.meals) {
      if (
        !m.deliveryAddress ||
        (previousDefault && sameDeliveryAddress(m.deliveryAddress, previousDefault))
      ) {
        m.deliveryAddress = validated;
      }
    }
    totals(next);
    return { data: next, flaggedSlots };
  }

  const slotStates = await getDeliverySlotStates(
    db,
    next.meals.map((m) => m.deliveryDay || m.day),
    nowMs,
  );

  // Handle "Nhận chung bữa trưa" or "Tách nhận riêng ca tối" on a specific day
  if (input.day && input.mergeDinnerToLunch) {
    const lunchMeals = next.meals.filter(
      (m) => (m.deliveryDay || m.day) === input.day && m.meal === "LUNCH",
    );
    const dinnerMeals = next.meals.filter(
      (m) => (m.deliveryDay || m.day) === input.day && m.meal === "DINNER",
    );
    if (!lunchMeals.length || !dinnerMeals.length) {
      throw new AppError("Ngày này cần có cả bữa trưa và bữa tối để gộp lượt.", 422);
    }
    const targetWindow = resolveWindow(
      lunchMeals[0].deliveryWindow,
      lunchMeals[0].shift,
    ).id;
    const lunchAddr = lunchMeals[0].deliveryAddress ?? next.defaultAddress ?? undefined;
    const dinnerAddr = dinnerMeals[0].deliveryAddress ?? next.defaultAddress ?? undefined;
    let chosenShared: DeliveryAddress | undefined = input.sharedAddress
      ? addressSchema.parse(input.sharedAddress)
      : undefined;
    if (!chosenShared) {
      if (lunchAddr && dinnerAddr && !sameDeliveryAddress(lunchAddr, dinnerAddr)) {
        return {
          data,
          flaggedSlots,
          needsSharedAddress: {
            day: input.day,
            targetWindow,
            candidates: [lunchAddr, dinnerAddr],
          },
        };
      }
      chosenShared = lunchAddr ?? dinnerAddr;
    }
    const slot = slotStates.find(
      (s) => s.day === input.day && s.deliveryWindow === targetWindow,
    );
    if (slot && !slot.available) {
      throw new AppError(
        `${dateLabel(input.day)} (${slot.label}): ${slot.reason}.`,
        409,
      );
    }
    for (const m of [...lunchMeals, ...dinnerMeals]) {
      m.deliveryWindow = targetWindow;
      m.shift = shiftForWindow(targetWindow);
      if (chosenShared) m.deliveryAddress = chosenShared;
    }
    totals(next);
    return { data: next, flaggedSlots };
  }

  if (input.day && input.splitDinnerToEvening) {
    const dinnerMeals = next.meals.filter(
      (m) => (m.deliveryDay || m.day) === input.day && m.meal === "DINNER",
    );
    const target =
      input.deliveryWindow && findWindowSpec(input.deliveryWindow)?.shift === "EVENING"
        ? input.deliveryWindow
        : slotStates.find(
              (s) =>
                s.day === input.day &&
                s.shift === "EVENING" &&
                s.available,
            )?.deliveryWindow ?? "17:00-18:00";
    const slot = slotStates.find(
      (s) => s.day === input.day && s.deliveryWindow === target,
    );
    if (slot && !slot.available) {
      throw new AppError(`${dateLabel(input.day)} (${slot.label}): ${slot.reason}.`, 409);
    }
    for (const m of dinnerMeals) {
      m.deliveryWindow = target;
      m.shift = "EVENING";
    }
    totals(next);
    return { data: next, flaggedSlots };
  }

  // Locate target meals by legKey or slotId or day+meal
  const currentLegs = groupDeliveryLegs(next.meals, next.defaultAddress);
  let targetMeals: Meal[] = [];
  if (input.legKey) {
    const leg = currentLegs.find((l) => l.key === input.legKey);
    if (leg) {
      const ids = new Set(leg.meals.map((m) => m.id));
      targetMeals = next.meals.filter((m) => ids.has(m.id));
    }
  } else if (input.slotId) {
    const found = next.meals.find((m) => m.id === input.slotId);
    if (found) targetMeals = [found];
  } else if (input.day) {
    targetMeals = next.meals.filter(
      (m) =>
        (m.deliveryDay || m.day) === input.day &&
        (!input.meal || m.meal === input.meal),
    );
  }
  if (!targetMeals.length) {
    throw new AppError("Không tìm thấy lượt giao cần cập nhật.", 404);
  }

  const anchorDay = targetMeals[0].deliveryDay || targetMeals[0].day;

  // Update delivery address on leg or following legs
  if (input.deliveryAddress !== undefined) {
    const validatedAddr = addressSchema.parse(input.deliveryAddress);
    if (input.applyAddressFollowing) {
      const anchorOrder = targetMeals.some((m) => m.meal === "LUNCH") ? 0 : 1;
      for (const m of next.meals) {
        const mDay = m.deliveryDay || m.day;
        const mOrder = m.meal === "LUNCH" ? 0 : 1;
        if (mDay > anchorDay || (mDay === anchorDay && mOrder >= anchorOrder)) {
          m.deliveryAddress = validatedAddr;
        }
      }
      if (!next.defaultAddress) next.defaultAddress = validatedAddr;
    } else {
      for (const m of targetMeals) {
        m.deliveryAddress = validatedAddr;
      }
    }
  }

  // Update delivery window on target meals + optional following scope
  if (input.deliveryWindow) {
    const winSpec = findWindowSpec(input.deliveryWindow);
    if (!winSpec) {
      throw new AppError("Khung giờ nhận hàng không hợp lệ.", 422);
    }
    for (const m of targetMeals) {
      if (!allowedWindowsForMeal(m.meal).some((w) => w.id === winSpec.id)) {
        throw new AppError(
          `${mealLabel(m.meal)} chỉ nhận trong khung giờ trưa (${allowedWindowsForMeal("LUNCH").map((w) => w.label).join(", ")}).`,
          422,
        );
      }
    }
    const primarySlot = slotStates.find(
      (s) => s.day === anchorDay && s.deliveryWindow === winSpec.id,
    );
    if (primarySlot && !primarySlot.available) {
      throw new AppError(
        `${dateLabel(anchorDay)} (${winSpec.label}): ${primarySlot.reason}.`,
        409,
      );
    }

    // If single DINNER meal switching to a LUNCH window on same day when LUNCH has a different address, prompt for shared address
    const targetHasDinnerOnly =
      targetMeals.every((m) => m.meal === "DINNER") && winSpec.shift === "LUNCH";
    if (targetHasDinnerOnly && !input.sharedAddress && input.deliveryAddress === undefined) {
      const sameDayLunch = next.meals.find(
        (m) =>
          (m.deliveryDay || m.day) === anchorDay &&
          m.meal === "LUNCH" &&
          resolveWindow(m.deliveryWindow, m.shift).id === winSpec.id,
      );
      if (sameDayLunch) {
        const lAddr = sameDayLunch.deliveryAddress ?? next.defaultAddress ?? undefined;
        const dAddr = targetMeals[0].deliveryAddress ?? next.defaultAddress ?? undefined;
        if (lAddr && dAddr && !sameDeliveryAddress(lAddr, dAddr)) {
          return {
            data,
            flaggedSlots,
            needsSharedAddress: {
              day: anchorDay,
              targetWindow: winSpec.id,
              candidates: [lAddr, dAddr],
            },
          };
        }
      }
    }

    const chosenShared = input.sharedAddress
      ? addressSchema.parse(input.sharedAddress)
      : undefined;

    for (const m of targetMeals) {
      m.deliveryWindow = winSpec.id;
      m.shift = winSpec.shift;
      if (chosenShared) m.deliveryAddress = chosenShared;
    }
    if (chosenShared) {
      for (const m of next.meals) {
        if ((m.deliveryDay || m.day) === anchorDay && m.deliveryWindow === winSpec.id) {
          m.deliveryAddress = chosenShared;
        }
      }
    }

    const scope = input.applyFollowingScope ?? "NONE";
    if (scope !== "NONE") {
      const targetMealKind = scope === "FOLLOWING_LUNCH" ? "LUNCH" : "DINNER";
      for (const m of next.meals) {
        const mDay = m.deliveryDay || m.day;
        if (m.meal !== targetMealKind || mDay <= anchorDay) continue;
        if (!allowedWindowsForMeal(m.meal).some((w) => w.id === winSpec.id)) {
          flaggedSlots.push({
            day: mDay,
            meal: m.meal,
            reason: `Không áp dụng được khung ${winSpec.label}.`,
          });
          continue;
        }
        const state = slotStates.find(
          (s) => s.day === mDay && s.deliveryWindow === winSpec.id,
        );
        if (state && !state.available) {
          flaggedSlots.push({
            day: mDay,
            meal: m.meal,
            reason: `${state.reason} — giữ nguyên khung giờ cũ.`,
          });
          continue;
        }
        m.deliveryWindow = winSpec.id;
        m.shift = winSpec.shift;
      }
    }
  }

  totals(next);
  return { data: next, flaggedSlots };
}

export type RescheduleInput = {
  legId: string;
  newWindow: DeliveryWindowId;
  newAddress?: unknown;
  applyFollowing?: boolean;
  sharedAddress?: unknown;
  confirm?: boolean;
};

export type ReschedulePlan = {
  oldShipping: number;
  newShipping: number;
  shippingDelta: number;
  oldLegs: {
    id: string;
    day: string;
    window: DeliveryWindowId;
    label: string;
    address: DeliveryAddress;
    meals: string[];
  }[];
  newLegs: {
    day: string;
    window: DeliveryWindowId;
    label: string;
    address: DeliveryAddress;
    meals: string[];
  }[];
  skippedLegs: { day: string; reason: string }[];
  nextSnapshot: DraftData;
  rebuiltLegs: GroupedDeliveryLeg[];
  releasedSlots: { day: string; deliveryWindow: DeliveryWindowId }[];
  acquiredSlots: { day: string; deliveryWindow: DeliveryWindowId }[];
  touchedDeliveryIds: string[];
};

export async function buildReschedulePlan(
  db: DB,
  order: Order,
  input: RescheduleInput,
  nowMs = Date.now(),
): Promise<ReschedulePlan> {
  const targetLeg = order.deliveries.find((d) => d.id === input.legId);
  if (!targetLeg) throw new AppError("Không tìm thấy lượt giao cần đổi.", 404);
  if (targetLeg.status !== "CONFIRMED" || targetLeg.issued_at) {
    throw new AppError(
      "Chỉ có thể đổi lịch cho lượt giao chưa xuất sơ chế.",
      409,
    );
  }
  const currentSpec = resolveWindow(targetLeg.delivery_window, targetLeg.shift);
  if (
    targetLeg.day < today() ||
    isWindowExpired(targetLeg.day, currentSpec.id, undefined, nowMs)
  ) {
    throw new AppError(
      "Lượt giao này đã qua hạn chốt đổi lịch.",
      409,
    );
  }

  const targetWin = findWindowSpec(input.newWindow);
  if (!targetWin) throw new AppError("Khung giờ mới không hợp lệ.", 422);

  const snapshot: DraftData = {
    ...order.snapshot,
    meals: order.snapshot.meals.map((m) => ({
      ...m,
      deliveryWindow: resolveWindow(m.deliveryWindow, m.shift).id,
      deliveryAddress: m.deliveryAddress ?? order.address,
    })),
  };

  const legMeals = (d: Order["deliveries"][number]) =>
    snapshot.meals.filter((m) =>
      m.deliveryId
        ? m.deliveryId === d.id
        : m.deliveryDay === d.day && m.shift === d.shift,
    );

  const primaryMeals = legMeals(targetLeg);
  if (!primaryMeals.length) {
    throw new AppError("Lượt giao không có món nào.", 409);
  }
  for (const m of primaryMeals) {
    if (!allowedWindowsForMeal(m.meal).some((w) => w.id === targetWin.id)) {
      throw new AppError(
        `${mealLabel(m.meal)} chỉ được chọn khung giờ ca trưa.`,
        422,
      );
    }
  }

  const validatedNewAddress = input.newAddress
    ? addressSchema.parse(input.newAddress)
    : targetLeg.address ?? order.address;

  const allDays = [
    ...new Set(order.deliveries.map((d) => d.day)),
  ];
  const slotStates = await getDeliverySlotStates(db, allDays, nowMs);

  const primarySlot = slotStates.find(
    (s) => s.day === targetLeg.day && s.deliveryWindow === targetWin.id,
  );
  // Check if staying in the exact same slot (e.g. address change only)
  const sameSlotAsBefore = targetWin.id === currentSpec.id;
  if (!sameSlotAsBefore && primarySlot && !primarySlot.available) {
    throw new AppError(
      `${dateLabel(targetLeg.day)} (${targetWin.label}): ${primarySlot.reason}. Giữ nguyên lịch đã xác nhận.`,
      409,
    );
  }

  const primaryHasLunch = primaryMeals.some((m) => m.meal === "LUNCH");
  const primaryHasDinner = primaryMeals.some((m) => m.meal === "DINNER");

  const affectedDeliveries: Order["deliveries"] = [targetLeg];
  const skippedLegs: { day: string; reason: string }[] = [];

  if (input.applyFollowing) {
    const candidates = order.deliveries
      .filter((d) => d.id !== targetLeg.id && d.day > targetLeg.day)
      .sort((a, b) => a.day.localeCompare(b.day));
    for (const d of candidates) {
      if (d.status !== "CONFIRMED" || d.issued_at) continue;
      const dMeals = legMeals(d);
      if (!dMeals.length) continue;
      const matchesType = primaryHasLunch
        ? dMeals.some((m) => m.meal === "LUNCH")
        : primaryHasDinner && dMeals.every((m) => m.meal === "DINNER");
      if (!matchesType) continue;
      const dCurrentWin = resolveWindow(d.delivery_window, d.shift).id;
      if (isWindowExpired(d.day, dCurrentWin, undefined, nowMs)) {
        skippedLegs.push({
          day: d.day,
          reason: "Lượt cũ đã qua hạn chốt đổi giờ.",
        });
        continue;
      }
      if (!dMeals.every((m) => allowedWindowsForMeal(m.meal).some((w) => w.id === targetWin.id))) {
        skippedLegs.push({
          day: d.day,
          reason: "Không tương thích khung giờ đã chọn.",
        });
        continue;
      }
      const dTargetSlot = slotStates.find(
        (s) => s.day === d.day && s.deliveryWindow === targetWin.id,
      );
      if (dCurrentWin !== targetWin.id && dTargetSlot && !dTargetSlot.available) {
        skippedLegs.push({
          day: d.day,
          reason: `${dTargetSlot.reason} — giữ nguyên lịch đã xác nhận.`,
        });
        continue;
      }
      affectedDeliveries.push(d);
    }
  }

  // Apply changes to affected meals inside nextSnapshot
  const affectedMealIds = new Set(
    affectedDeliveries.flatMap((d) => legMeals(d).map((m) => m.id)),
  );
  for (const m of snapshot.meals) {
    if (affectedMealIds.has(m.id)) {
      m.deliveryWindow = targetWin.id;
      m.shift = targetWin.shift;
      m.deliveryAddress = validatedNewAddress;
    }
  }

  totals(snapshot);
  const rebuiltLegs = groupDeliveryLegs(snapshot.meals, order.address);

  // Determine exact slot delta between old confirmed deliveries (non-cancelled) and new rebuilt legs
  const activeOldDeliveries = order.deliveries.filter((d) => d.status !== "CANCELLED");
  const oldSlotCounts = new Map<string, number>();
  for (const d of activeOldDeliveries) {
    const w = resolveWindow(d.delivery_window, d.shift).id;
    const key = `${d.day}|${w}`;
    oldSlotCounts.set(key, (oldSlotCounts.get(key) ?? 0) + 1);
  }
  const newSlotCounts = new Map<string, number>();
  for (const leg of rebuiltLegs) {
    const key = `${leg.day}|${leg.deliveryWindow}`;
    newSlotCounts.set(key, (newSlotCounts.get(key) ?? 0) + 1);
  }
  const releasedSlots: { day: string; deliveryWindow: DeliveryWindowId }[] = [];
  const acquiredSlots: { day: string; deliveryWindow: DeliveryWindowId }[] = [];
  for (const [key, oldCount] of oldSlotCounts) {
    const newCount = newSlotCounts.get(key) ?? 0;
    if (oldCount > newCount) {
      const [day, w] = key.split("|") as [string, DeliveryWindowId];
      for (let i = 0; i < oldCount - newCount; i++) {
        releasedSlots.push({ day, deliveryWindow: w });
      }
    }
  }
  for (const [key, newCount] of newSlotCounts) {
    const oldCount = oldSlotCounts.get(key) ?? 0;
    if (newCount > oldCount) {
      const [day, w] = key.split("|") as [string, DeliveryWindowId];
      for (let i = 0; i < newCount - oldCount; i++) {
        acquiredSlots.push({ day, deliveryWindow: w });
      }
    }
  }

  return {
    oldShipping: order.shipping,
    newShipping: snapshot.shipping,
    shippingDelta: snapshot.shipping - order.shipping,
    oldLegs: activeOldDeliveries.map((d) => {
      const w = resolveWindow(d.delivery_window, d.shift);
      return {
        id: d.id,
        day: d.day,
        window: w.id,
        label: w.label,
        address: d.address ?? order.address,
        meals: legMeals(d).map((m) => m.name),
      };
    }),
    newLegs: rebuiltLegs.map((l) => ({
      day: l.day,
      window: l.deliveryWindow,
      label: resolveWindow(l.deliveryWindow, l.shift).label,
      address: l.address ?? order.address,
      meals: l.meals.map((m) => m.name),
    })),
    skippedLegs,
    nextSnapshot: snapshot,
    rebuiltLegs,
    releasedSlots,
    acquiredSlots,
    touchedDeliveryIds: affectedDeliveries.map((d) => d.id),
  };
}

export async function rescheduleOrder(
  s: Session,
  orderId: string,
  input: RescheduleInput,
  providedDb?: DB,
  nowMs = Date.now(),
) {
  if (!s.user) throw new AppError("Vui lòng đăng nhập.", 401);
  const execute = async (db: DB) => {
    const row = (
      await db.query(
        "SELECT o.*, COALESCE((SELECT jsonb_agg(d ORDER BY d.day, CASE WHEN d.shift='LUNCH' THEN 0 ELSE 1 END) FROM deliveries d WHERE d.order_id=o.id),'[]') AS deliveries FROM orders o WHERE o.id=$1 AND o.user_id=$2 FOR UPDATE OF o",
        [orderId, s.user!.id],
      )
    ).rows[0] as Order | undefined;
    if (!row) throw new AppError("Không tìm thấy đơn hàng.", 404);

    // Lock existing deliveries and kits for this order
    await db.query(
      "SELECT id FROM deliveries WHERE order_id=$1 FOR UPDATE",
      [orderId],
    );
    const kits = (
      await db.query(
        "SELECT * FROM kitchen_kits WHERE order_id=$1 FOR UPDATE",
        [orderId],
      )
    ).rows;

    const plan = await buildReschedulePlan(db, row, input, nowMs);

    // Lock and adjust time slots atomically
    await releaseDeliveryTimeSlots(db, plan.releasedSlots);
    await acquireDeliveryTimeSlots(db, plan.acquiredSlots, nowMs);

    // Keep non-CONFIRMED / CANCELLED deliveries intact, rebuild CONFIRMED legs cleanly
    const existingConfirmed = row.deliveries.filter(
      (d) => d.status === "CONFIRMED" && !d.issued_at,
    );
    const existingNonConfirmed = row.deliveries.filter(
      (d) => d.status !== "CONFIRMED" || !!d.issued_at,
    );
    const lockedMealIds = new Set(
      existingNonConfirmed.flatMap((d) =>
        row.snapshot.meals
          .filter((m) =>
            m.deliveryId
              ? m.deliveryId === d.id
              : m.deliveryDay === d.day && m.shift === d.shift,
          )
          .map((m) => m.id),
      ),
    );

    const editableLegs = plan.rebuiltLegs.filter((leg) =>
      leg.meals.some((m) => !lockedMealIds.has(m.id)),
    );

    const reusedIds = new Set<string>();
    const updatedDeliveries: { leg: GroupedDeliveryLeg; deliveryId: string }[] = [];

    for (const leg of editableLegs) {
      // Reuse existing delivery ID if matching day+window or any unused confirmed ID
      const matchingExisting = existingConfirmed.find(
        (d) =>
          !reusedIds.has(d.id) &&
          d.day === leg.day &&
          resolveWindow(d.delivery_window, d.shift).id === leg.deliveryWindow &&
          addressFingerprint(d.address ?? row.address) === leg.addressKey,
      ) ?? existingConfirmed.find((d) => !reusedIds.has(d.id));

      const deliveryId = matchingExisting ? matchingExisting.id : randomUUID();
      reusedIds.add(deliveryId);
      const legAddress = leg.address ?? row.address;
      if (matchingExisting) {
        await db.query(
          "UPDATE deliveries SET day=$2, shift=$3, delivery_window=$4, address=$5, address_key=$6, version=version+1 WHERE id=$1",
          [
            deliveryId,
            leg.day,
            leg.shift,
            leg.deliveryWindow,
            legAddress,
            leg.addressKey,
          ],
        );
      } else {
        await ensureDirectDeliverySlots(db, [{ day: leg.day, shift: leg.shift }]);
        await db.query(
          "INSERT INTO deliveries(id,order_id,day,shift,delivery_window,address,address_key,status) VALUES($1,$2,$3,$4,$5,$6,$7,'CONFIRMED')",
          [
            deliveryId,
            orderId,
            leg.day,
            leg.shift,
            leg.deliveryWindow,
            legAddress,
            leg.addressKey,
          ],
        );
      }
      updatedDeliveries.push({ leg, deliveryId });
      for (const m of leg.meals) {
        m.deliveryId = deliveryId;
      }
    }

    // Re-link kitchen_kits for edited meals BEFORE deleting unused deliveries
    for (const { leg, deliveryId } of updatedDeliveries) {
      const legAddress = leg.address ?? row.address;
      for (const m of leg.meals) {
        if (lockedMealIds.has(m.id)) continue;
        const kit = kits.find((k) => k.meal_id === m.id);
        if (kit) {
          await db.query(
            "UPDATE kitchen_kits SET delivery_id=$2, meal_data=$3, recipient=$4, version=version+1 WHERE id=$1",
            [kit.id, deliveryId, m, legAddress],
          );
        }
      }
    }

    // Delete any obsolete confirmed deliveries that were merged away
    for (const oldD of existingConfirmed) {
      if (!reusedIds.has(oldD.id)) {
        await db.query("DELETE FROM deliveries WHERE id=$1", [oldD.id]);
      }
    }

    // Sync delivery_shifts booked count for legacy queries
    for (const d of existingConfirmed) {
      await db.query(
        "UPDATE delivery_shifts SET booked=GREATEST(0,booked-1) WHERE day=$1 AND shift=$2",
        [d.day, d.shift],
      );
    }
    for (const { leg } of updatedDeliveries) {
      await ensureDirectDeliverySlots(db, [{ day: leg.day, shift: leg.shift }]);
      await db.query(
        "UPDATE delivery_shifts SET booked=booked+1 WHERE day=$1 AND shift=$2",
        [leg.day, leg.shift],
      );
    }

    await db.query(
      "INSERT INTO order_revisions(id,order_id,actor,reason,snapshot) VALUES($1,$2,$3,$4,$5)",
      [
        randomUUID(),
        orderId,
        s.user!.id,
        "Khách đổi giờ hoặc địa chỉ nhận hàng",
        row.snapshot,
      ],
    );

    const primaryAddress =
      updatedDeliveries[0]?.leg.address ?? row.address;
    await db.query(
      "UPDATE orders SET snapshot=$2, shipping=$3, total=$4, address=$5 WHERE id=$1",
      [
        orderId,
        plan.nextSnapshot,
        plan.newShipping,
        plan.nextSnapshot.total,
        primaryAddress,
      ],
    );

    return {
      ok: true,
      orderId,
      shippingDelta: plan.shippingDelta,
      skippedLegs: plan.skippedLegs,
    };
  };

  return providedDb ? execute(providedDb) : transaction(execute);
}
