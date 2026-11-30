import { test } from "node:test";
import assert from "node:assert/strict";
import { WEEKLY_MENU_DISHES } from "../src/lib/weekly-menu-42";
import {
  PACK_DAYS,
  currentPackWeek,
  WEEKLY_PACKS,
  packSelection,
} from "../src/lib/weekly-packs";

test("Five style packages use exactly the supplied seven lunch/dinner pairs", () => {
  const expected = [
    [
      "M03/M06",
      "M08/M10",
      "M14/M16",
      "M19/M22",
      "M26/M30",
      "M33/M36",
      "M37/M41",
    ],
    [
      "M02/M04",
      "M08/M12",
      "M13/M18",
      "M21/M23",
      "M25/M30",
      "M33/M36",
      "M38/M42",
    ],
    [
      "M01/M04",
      "M08/M11",
      "M15/M18",
      "M19/M22",
      "M25/M28",
      "M31/M36",
      "M39/M42",
    ],
    [
      "M03/M04",
      "M07/M10",
      "M15/M17",
      "M19/M22",
      "M27/M30",
      "M32/M34",
      "M39/M40",
    ],
    [
      "M01/M05",
      "M09/M12",
      "M15/M17",
      "M20/M24",
      "M25/M29",
      "M31/M35",
      "M39/M40",
    ],
  ];
  assert.equal(WEEKLY_PACKS.length, 5);
  WEEKLY_PACKS.forEach((pack, i) => {
    assert.deepEqual(
      PACK_DAYS.map((day) => pack.menu[day].join("/")),
      expected[i],
    );
    PACK_DAYS.forEach((day) =>
      pack.menu[day].forEach((code, meal) =>
        assert(
          WEEKLY_MENU_DISHES.some(
            (d) =>
              d.maMon === code &&
              d.thu === day &&
              d.buaAn === (meal === 0 ? "Bữa Trưa" : "Bữa Tối"),
          ),
        ),
      ),
    );
  });
});
test("Selected nonconsecutive days keep the fixed pair and correct two-person prices", () => {
  const pack = WEEKLY_PACKS[0];
  const selected = packSelection(pack, ["Thứ 2", "Thứ 4"], 2);
  assert.deepEqual(
    selected.map((m) => m.code),
    ["M03", "M06", "M14", "M16"],
  );
  assert.deepEqual(
    selected.map((m) => m.meal),
    ["LUNCH", "DINNER", "LUNCH", "DINNER"],
  );
  assert(selected.every((m) => m.price === m.dish.price2));
  assert.deepEqual(packSelection(pack, [], 1), []);
});

test("Week boundaries follow Vietnam midnight, not the computer timezone", () => {
  const sunday = currentPackWeek(new Date("2026-12-06T16:59:59Z"));
  assert.equal(sunday.start, "2026-11-30");
  assert.equal(sunday.end, "2026-12-06");
  assert.equal(sunday.dates["Thứ 2"], "2026-11-30");
  const monday = currentPackWeek(new Date("2026-12-06T17:00:00Z"));
  assert.equal(monday.start, "2026-12-07");
  assert.equal(monday.end, "2026-12-13");
});
test("A week spanning two years shows both years without changing meal codes", () => {
  const week = currentPackWeek(new Date("2027-01-01T00:00:00Z"));
  assert.equal(week.label, "28/12/2026 – 03/01/2027");
  assert.equal(week.dates["Chủ nhật"], "2027-01-03");
});
