import type { CalendarLayout } from "../types";
import { dateKey, parseDate } from "./academicDate";

export function yearValid(y: number) {
  return Number.isInteger(y) && y >= 1000 && y < 9999;
}

function first(y: number, m: number) {
  return new Date(m < 4 ? y + 1 : y, m - 1, 1);
}

export function changeYear(months: CalendarLayout["months"], from: number, to: number) {
  const review: string[] = [];
  for (const [key, ml] of Object.entries(months)) {
    const old = first(from, Number(key));
    const next = first(to, Number(key));
    const custom = ml.firstCellDate && ml.firstCellDate !== dateKey(old);
    if (custom || ml.leadingBlanks !== old.getDay() || ml.trailingBlanks) review.push(key);
    if (!custom) {
      ml.firstCellDate = dateKey(next);
      if (ml.leadingBlanks === old.getDay()) ml.leadingBlanks = next.getDay();
    }
  }
  return review;
}

// Check adjacent panels together. A printed month may include its neighbour's dates.
export function inspectLayout(layout: CalendarLayout, exporting = true) {
  const { year, images, months } = layout;
  if (!yearValid(year) || !images || !months || Array.isArray(images) || Array.isArray(months)
      || typeof images !== "object" || typeof months !== "object"
      || Object.values(images).some(path => typeof path !== "string")) throw new Error("年度・画像・月設定が不正です。");
  const covered = new Set<string>();
  const warnings = new Set<string>();
  for (const [key, ml] of Object.entries(months)) {
    const fail = (field: string): never => { throw new Error(key + "月の" + field + "を確認してください。"); };
    if (!/^(?:[1-9]|1[0-2])$/.test(key) || !ml || typeof ml !== "object") fail("設定");
    const path = images[ml.imageId || "page1"];
    if (exporting && (typeof path !== "string" || !path.trim())) fail("画像 " + ml.imageId);
    if (exporting && /calendar_\d{4}/.test(path!) && !path!.includes("calendar_" + year)) warnings.add(key + "月の画像 " + path);
    const start = first(year, Number(key));
    const d = ml.firstCellDate == null ? new Date(start) : parseDate(ml.firstCellDate);
    const lead = ml.leadingBlanks ?? start.getDay();
    const tail = ml.trailingBlanks ?? 0;
    if (![lead, tail].every(n => Number.isInteger(n) && n >= 0 && n <= 6)
       || ![3,4,5,6].includes(ml.rowCount ?? 5)) fail("行数・空白");
    const box = ml.monthBox;
    if (!box || ![box.x,box.y,box.width,box.height,...Object.values(ml.gridOffset ?? {})].every(Number.isFinite)
        || box.width <= 0 || box.height <= 0) fail("範囲");
    const earliest = new Date(start);
    earliest.setDate(earliest.getDate()-6);
    if (d < earliest || d > new Date(start.getFullYear(), start.getMonth(),7)) fail("先頭日 " + ml.firstCellDate);
    if (d.getDay() !== lead) warnings.add(key+"月の曜日");
    for (let i=lead; i<(ml.rowCount ?? 5)*7-tail; i++) {
      covered.add(dateKey(d));
      d.setDate(d.getDate()+1);
    }
  }
  for (const key of Object.keys(months)) {
    const d = first(year, Number(key));
    while (d.getMonth()+1 === Number(key)) {
      if (!covered.has(dateKey(d))) { warnings.add(key+"月の未配置日 "+dateKey(d)); break; }
      d.setDate(d.getDate()+1);
    }
  }
  return [...warnings];
}
