import { expect, test } from "vitest";
import { inspectLayout, changeYear } from "../src/utils/mapperLayout";
import { monthRange, orderMonths } from "../src/utils/scheduleDisplay";
import type { CalendarLayout } from "../src/types";
import formal from "../src/data/calendar_layout_2026.json";
import preview from "../src/data/calendar_layout_2027_preview.json";
test("existing panel coverage includes adjacent dates", () => {
  for (const file of [formal,preview]) expect(inspectLayout(file as CalendarLayout)).toEqual([]);
  const layout = structuredClone(preview) as CalendarLayout;
  expect(changeYear(layout.months,2027,2028)).toContain("5");
  expect(layout.months[1]?.firstCellDate).toBe("2029-01-01");
  layout.year = 2028;
  expect(() => inspectLayout(layout)).toThrow(/5月/);
  expect(() => inspectLayout({...layout, months:{"13":layout.months[1]!}})).toThrow();
  expect(() => inspectLayout({...layout, images:{}})).toThrow(/画像/);
});
test("academic range, empty intensive and column order", () => {
  expect(monthRange(2027,true,[],{start:"2028-01-28",end:"2028-02-03"})?.endMonth).toBe(2);
  expect(monthRange(2027,false,[])?.minDate.getMonth()).toBe(3);
  expect(orderMonths([1,2,3,4,5],true)).toEqual([1,4,2,5,3]);
});
