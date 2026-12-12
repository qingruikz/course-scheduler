import type { ScheduleItem } from "../types";
import { parseDate } from "./academicDate";

/**
 * 同日に複数授業がある場合の回数表示をフォーマット
 * 連続: [1,2] -> "1-2"
 * 非連続: [1,3] -> "1,3"
 * 混在: [1,2,4,5] -> "1-2,4-5"
 */
export function formatClassNumbersDisplay(classNumbers: number[]): string {
  if (classNumbers.length === 0) return "";
  if (classNumbers.length === 1) return String(classNumbers[0]);

  const sorted = [...classNumbers].sort((a, b) => a - b);
  const ranges: string[] = [];
  let rangeStart = sorted[0]!;
  let rangeEnd = rangeStart;

  for (let i = 1; i < sorted.length; i++) {
    const n = sorted[i]!;
    if (n === rangeEnd + 1) {
      rangeEnd = n;
    } else {
      ranges.push(rangeStart === rangeEnd ? String(rangeStart) : `${rangeStart}-${rangeEnd}`);
      rangeStart = n;
      rangeEnd = n;
    }
  }
  ranges.push(rangeStart === rangeEnd ? String(rangeStart) : `${rangeStart}-${rangeEnd}`);
  return ranges.join(",");
}


export function getDayDisplayInfo(items: ScheduleItem[] | undefined) {
  if (!items?.length) return null;
  const classes = items.filter((i) => !i.isHoliday && i.classNumber != null);
  const holidayItem = items.find((i) => i.isHoliday);
  if (holidayItem) {
    return { isHoliday: true as const, dateStr: holidayItem.dateStr, reason: holidayItem.holidayReason };
  }
  if (classes.length === 0) return null;
  const classNumbers = classes.map((i) => i.classNumber!);
  return {
    isHoliday: false as const,
    classNumberDisplay: formatClassNumbersDisplay(classNumbers),
    modes: [...new Set(classes.map(c => c.deliveryMode ?? "face-to-face"))],
    delivery: classes.map(c => "第" + c.classNumber + "回 " + (c.deliveryMode === "online"
      ? "オンライン（同時双方向型）" : c.deliveryMode === "on-demand" ? "オンライン（オンデマンド）" : "対面")).join("、"),
    dateStr: classes[0]!.dateStr,
  };
}

export function calendarIndex(rows: ScheduleItem[]) {
  const dates = new Map<string, ScheduleItem[]>();
  for (const item of rows) {
    const group = dates.get(item.dateKey) ?? [];
    group.push(item);
    dates.set(item.dateKey, group);
  }
  return (day: number, dateStr: string) => {
    const items = dates.get(dateStr);
    const info = getDayDisplayInfo(items);
    return { day, dateStr, isHighlighted: !!items, isHoliday: !!info?.isHoliday,
      holidayReason: info?.isHoliday ? info.reason : undefined, scheduleInfo: items, dayDisplayInfo: info };
  };
}

export function monthRange(year: number | undefined, limit: boolean, rows: ScheduleItem[],
  empty?: { start: string; end: string } | null) {
  if (year && !limit) return { minDate: new Date(year,3,1), endYear: year+1, endMonth: 2 };
  if (!empty && !rows.length) return null;
  const dates = rows.map(row => row.date.getTime());
  const minDate = empty ? parseDate(empty.start) : new Date(Math.min(...dates));
  const last = empty ? parseDate(empty.end) : new Date(Math.max(...dates));
  const end = new Date(last.getFullYear(),last.getMonth() + Number(limit),1);
  return { minDate, endYear: end.getFullYear(), endMonth: end.getMonth() };
}

export function orderMonths<T>(months: T[], twoColumns: boolean) {
  if (!twoColumns) return months;
  const half = Math.ceil(months.length / 2);
  return months.map((_, i) => months[Math.floor(i / 2) + (i % 2) * half]!);
}
