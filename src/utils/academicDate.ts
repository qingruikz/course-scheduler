import type { SemesterOption } from "../types";

export const semesters = [
  "1学期", "2学期", "3学期", "4学期", "前期", "後期",
  "夏期集中授業期間", "春季集中授業期間",
] as const;

export function semesterName(input: unknown): SemesterOption {
  const name = input === "春期集中授業期間" ? "春季集中授業期間" : input;
  const match = semesters.find(term => term === name);
  if (!match) throw new Error("学期が不正です: " + String(input));
  return match;
}

export function isIntensive(name: SemesterOption) {
  return name === "夏期集中授業期間" || name === "春季集中授業期間";
}

// Date objects used by the UI represent local calendar days, never UTC timestamps.
export function dateKey(d: Date): string {
  if (!Number.isFinite(d.getTime())) throw new Error("無効な日付です");
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return [d.getFullYear(), m, String(d.getDate()).padStart(2, "0")].join("-");
}

export function parseDate(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  const result = new Date(year!, month! - 1, day!);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || dateKey(result) !== key)
    throw new Error("日付が不正です: " + key);
  return result;
}

export function legacyDate(key: string): string {
  const match = /^(\d{4})(?:年|-)(\d{1,2})(?:月|-)(\d{1,2})(?:日(?:（.曜日?）|（.）)?)?$/.exec(key);
  if (!match) throw new Error("日付が不正です: " + key);
  return dateKey(parseDate([match[1], match[2]!.padStart(2,"0"), match[3]!.padStart(2,"0")].join("-")));
}

export function dateRange(start: string, end: string) {
  const first = parseDate(start);
  const last = parseDate(end);
  if (first > last) throw new Error("期間が逆です: " + start + " ～ " + end);
  const days: string[] = [];
  for (const d = first; d <= last; d.setDate(d.getDate() + 1)) days.push(dateKey(d));
  return days;
}
