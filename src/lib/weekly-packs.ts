import { WEEKLY_MENU_DISHES, type DayOfWeek } from "./weekly-menu-42";
import { addDays, weekStart } from "./domain";

export const PACK_DAYS: DayOfWeek[] = [
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
  "Chủ nhật",
];
export function packDateLabel(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
export function packWeekLabel(start: string) {
  const end = addDays(start, 6);
  const startYear = start.slice(0, 4);
  const endYear = end.slice(0, 4);
  const first = packDateLabel(start) + (startYear !== endYear ? "/" + startYear : "");
  return `${first} – ${packDateLabel(end)}/${endYear}`;
}
export function currentPackWeek(now = new Date()) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const start = weekStart(day);
  const end = addDays(start, 6);
  return {
    start,
    end,
    label: packWeekLabel(start),
    dates: Object.fromEntries(
      PACK_DAYS.map((name, i) => [name, addDays(start, i)]),
    ) as Record<DayOfWeek, string>,
  };
}
export type PackMenu = Record<DayOfWeek, [string, string]>;
export type WeeklyPackDef = {
  id: string;
  title: string;
  brief: string;
  menu: PackMenu;
};
function menu(rows: [string, string][]): PackMenu {
  return Object.fromEntries(
    PACK_DAYS.map((day, i) => [day, rows[i]]),
  ) as PackMenu;
}
export const WEEKLY_PACKS: WeeklyPackDef[] = [
  {
    id: "everyday-balance",
    title: "Everyday Balance",
    brief: "Thực đơn cân bằng, đa dạng món ăn cho mỗi ngày.",
    menu: menu([
      ["M03", "M06"],
      ["M08", "M10"],
      ["M14", "M16"],
      ["M19", "M22"],
      ["M26", "M30"],
      ["M33", "M36"],
      ["M37", "M41"],
    ]),
  },
  {
    id: "asian-comfort",
    title: "Asian Comfort",
    brief: "Hương vị Á Đông quen thuộc, gần gũi với bữa cơm nhà.",
    menu: menu([
      ["M02", "M04"],
      ["M08", "M12"],
      ["M13", "M18"],
      ["M21", "M23"],
      ["M25", "M30"],
      ["M33", "M36"],
      ["M38", "M42"],
    ]),
  },
  {
    id: "diverse-mix",
    title: "Diverse Mix",
    brief: "Khám phá nhiều nguyên liệu và cách chế biến khác nhau.",
    menu: menu([
      ["M01", "M04"],
      ["M08", "M11"],
      ["M15", "M18"],
      ["M19", "M22"],
      ["M25", "M28"],
      ["M31", "M36"],
      ["M39", "M42"],
    ]),
  },
  {
    id: "fresh-rotation",
    title: "Fresh Rotation",
    brief: "Thực đơn tươi mới, thay đổi món thường xuyên trong tuần.",
    menu: menu([
      ["M03", "M04"],
      ["M07", "M10"],
      ["M15", "M17"],
      ["M19", "M22"],
      ["M27", "M30"],
      ["M32", "M34"],
      ["M39", "M40"],
    ]),
  },
  {
    id: "home-style-mix",
    title: "Home-style Mix",
    brief: "Những món ăn thân thuộc, mang cảm giác cơm nhà.",
    menu: menu([
      ["M01", "M05"],
      ["M09", "M12"],
      ["M15", "M17"],
      ["M20", "M24"],
      ["M25", "M29"],
      ["M31", "M35"],
      ["M39", "M40"],
    ]),
  },
];
export const WEEKLY_PACK_IDS = new Set(WEEKLY_PACKS.map((p) => p.id));
export function packDish(code: string) {
  return WEEKLY_MENU_DISHES.find((d) => d.maMon === code);
}
export function packSelection(
  pack: WeeklyPackDef,
  days: DayOfWeek[],
  servings: 1 | 2,
) {
  return PACK_DAYS.filter((day) => days.includes(day)).flatMap((day) =>
    pack.menu[day].map((code, index) => {
      const dish = packDish(code)!;
      return {
        day,
        meal: index === 0 ? ("LUNCH" as const) : ("DINNER" as const),
        code,
        dish,
        price: servings === 1 ? dish.price1 : dish.price2,
      };
    }),
  );
}
