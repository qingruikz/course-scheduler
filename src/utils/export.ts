import { isIntensive, dateKey, legacyDate, parseDate } from "./academicDate";
import { validTimes } from "./icsOptions";
import * as XLSX from "xlsx";
import type {
  ScheduleItem,
  IcsExportOptions,
  IcsSlot,
  ClassSlot,
  SemesterOption,
  DayOfWeek,
  DeliveryMode,
  CalendarEvent,
  CalendarEventsIcsOptions,
} from "../types";
import { PERIOD_TIMES_MAP } from "./periodTimes";

const DAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];
/** RRULE BYDAY 用（0=日〜6=土） */
const BYDAY_ICS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function exportToExcel(
  schedule: ScheduleItem[],
  filename: string = "schedule.xlsx",
) {
  const data = schedule.map((item) => {
    if (item.isHoliday) {
      return {
        日付: item.dateStr,
        曜日: item.dayOfWeek,
        授業回数: "",
        実施方法: "",
        備考: `（休講）${item.holidayReason}`,
      };
    } else {
      const deliveryModeText =
        item.deliveryMode === "online"
          ? "オンライン"
          : item.deliveryMode === "on-demand"
            ? "オンライン（オンデマンド）"
            : "対面";
      return {
        日付: item.dateStr,
        曜日: item.dayOfWeek,
        授業回数: `第${item.classNumber}回`,
        実施方法: deliveryModeText,
        備考: "",
      };
    }
  });

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "授業日程");

  XLSX.writeFile(wb, filename);
}

export function exportToTXT(
  schedule: ScheduleItem[],
  filename: string = "schedule.txt",
) {
  const lines = schedule.map((item) => {
    if (item.isHoliday) {
      return `${item.dateStr} （休講）${item.holidayReason}`;
    } else {
      const deliveryModeText =
        item.deliveryMode === "online"
          ? "オンライン"
          : item.deliveryMode === "on-demand"
            ? "オンライン（オンデマンド）"
            : "対面";
      return `${item.dateStr} 第${item.classNumber}回 ${deliveryModeText}`;
    }
  });

  const content = lines.join("\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToMarkdown(
  schedule: ScheduleItem[],
  filename: string = "schedule.md",
) {
  const lines = schedule.map((item) => {
    if (item.isHoliday) {
      return `- ${item.dateStr} （休講）${item.holidayReason}`;
    } else {
      const deliveryModeText =
        item.deliveryMode === "online"
          ? "オンライン"
          : item.deliveryMode === "on-demand"
            ? "オンライン（オンデマンド）"
            : "対面";
      return `- ${item.dateStr} 第${item.classNumber}回 ${deliveryModeText}`;
    }
  });

  const content = `# 授業日程\n\n${lines.join("\n")}\n`;
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToJSON(
  schedule: ScheduleItem[],
  filename: string = "schedule.json",
) {
  const data = schedule.map((item) => ({
    date: item.dateStr,
    dayOfWeek: item.dayOfWeek,
    classNumber: item.classNumber || null,
    isHoliday: item.isHoliday,
    holidayReason: item.holidayReason || null,
    deliveryMode: item.deliveryMode || null,
  }));

  const content = JSON.stringify(data, null, 2);
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** ICS の値で改行・バックスラッシュをエスケープ */
function escapeIcsValue(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/[,;]/g, char => "\\" + char);
}

function foldLine(line: string): string {
  const encoder = new TextEncoder();
  let folded = "";
  let length = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 75) {
      folded += "\r\n ";
      length = 1;
    }
    folded += char;
    length += size;
  }
  return folded;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Date と HH:mm から YYYYMMDDTHHmmss を生成（ローカル） */
function formatIcsDateTime(d: Date, timeStr: string): string {
  const parts = timeStr.split(":").map(Number);
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const y = d.getFullYear();
  const mo = d.getMonth() + 1;
  const day = d.getDate();
  return `${y}${pad2(mo)}${pad2(day)}T${pad2(h)}${pad2(m)}00`;
}

function getStartEndForSlot(slot: IcsSlot): { start: string; end: string } {
  if (slot.period === null && !validTimes(slot.customStart, slot.customEnd))
    throw new Error("時刻が不正です。");
  if (slot.period !== null && !PERIOD_TIMES_MAP[slot.period]) throw new Error("時限が不正です。");
  const fromMap =
    slot.period !== null ? PERIOD_TIMES_MAP[slot.period] : undefined;
  if (fromMap) {
    return fromMap;
  }
  return {
    start: slot.customStart ?? "09:00",
    end: slot.customEnd ?? "10:30",
  };
}

/** スロットの「火4限（15:00～16:40）」形式ラベル。dateStr ありの場合は「YYYY/MM/DD N限」 */
function slotTimeLabel(slot: IcsSlot): string {
  const { start, end } = getStartEndForSlot(slot);
  if (slot.dateStr) {
    const [y, m, d] = slot.dateStr.split("-");
    const periodStr = slot.period !== null ? `${slot.period}限` : "カスタム";
    return `${y}/${Number(m)}/${Number(d)} ${periodStr}（${start}～${end}）`;
  }
  const dayShort = DAY_NAMES[slot.dayOfWeek];
  const periodStr = slot.period !== null ? `${slot.period}限` : "カスタム";
  return `${dayShort}${periodStr}（${start}～${end}）`;
}

/** 実施形態の表示ラベル（SUMMARY 用） */
function deliveryTypeSummarySuffix(mode: DeliveryMode | undefined): string {
  if (mode === "on-demand") return "オンデマンド";
  if (mode === "face-to-face") return "対面";
  if (mode === "online") return "オンライン";
  return "";
}

/** RT: 教室があればその値、なければ対面は空・オンラインは「オンライン」。OD: 常に「オンデマンド」。deliveryType 未設定時は slot.room をそのまま使用 */
function getLocationForSlot(slot: IcsSlot): string {
  const mode = slot.deliveryType as DeliveryMode | undefined;
  const room = (slot.room ?? "").trim();
  if (mode === "on-demand") return "オンデマンド";
  if (mode === "face-to-face") return room;
  if (mode === "online") return room || "オンライン";
  return room || "";
}

function alarmTrigger(minutes: number): string {
  if (minutes >= 1440) {
    const days = Math.round(minutes / 1440);
    return `-P${days}D`;
  }
  return `-PT${minutes}M`;
}

/** ファイル名に使えない文字を除去 */
export function sanitizeFilename(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, "").trim() || "schedule";
}

export interface CourseCalendar {
  schedule: ScheduleItem[];
  options: IcsExportOptions;
  semester: SemesterOption;
  year: number;
  subject: string;
}

function eventId(parts: (string | number)[]) {
  return encodeURIComponent(JSON.stringify(parts)) + "@course-scheduler";
}

function appendCourse(lines: string[], course: CourseCalendar) {
  const { options, semester, schedule, subject, year } = course;
  const dated = isIntensive(semester);
  if (!options.slots.length || options.slots.some(slot => dated !== !!slot.dateStr))
    throw new Error(subject + " の日付が不正です。");
  const occurrences = new Map<string, number>();
  const classes = schedule.filter(item => !item.isHoliday);
  for (const [index, slot] of options.slots.entries()) {
    const mode = slot.deliveryType;
    if (mode === "on-demand" && slot.addToCalendar === false) continue;
    const dates = dated
      ? [parseDate(legacyDate(slot.dateStr ?? ""))]
      : classes.filter(item => item.slotIndex === index).map(item => item.date);
    if (!dates.length) continue;
    const first = dates[0]!;
    const last = dates[dates.length - 1]!;
    const { start, end } = getStartEndForSlot(slot);
    if (!validTimes(start, end)) throw new Error(subject + " の授業時間が不正です。");
    const location = getLocationForSlot(slot);
    const suffix = options.addDeliveryToSummary && mode ? "（" + deliveryTypeSummarySuffix(mode) + "）" : "";
    const description = [
      "【講義情報】", "科目名　　：" + options.subjectName,
      (dated ? "日付・時限：" : "曜日・時限：" + semester) + slotTimeLabel(slot),
      "教室　　　：" + location,
    ].join("\n") + (options.customMemo?.trim() ? "\n\n" + options.customMemo.trim() : "");
    const key = slot.sourceKey ?? String(index);
    const ordinal = occurrences.get(key) ?? 0;
    occurrences.set(key, ordinal + 1);
    const identity = dated ? [dateKey(first), key, ordinal] : [index];
    lines.push("BEGIN:VEVENT",
      "UID:" + eventId(["class", year, semester, subject, ...identity]),
      "DTSTART:" + formatIcsDateTime(first, start),
      "DTEND:" + formatIcsDateTime(first, end));
    if (!dated) {
      lines.push("RRULE:FREQ=WEEKLY;BYDAY=" + BYDAY_ICS[first.getDay()] + ";UNTIL=" + formatIcsDateTime(last, start));
      const actual = new Set(dates.map(dateKey));
      for (const d = new Date(first); d < last; d.setDate(d.getDate() + 7)) {
        if (!actual.has(dateKey(d))) lines.push("EXDATE:" + formatIcsDateTime(d, start));
      }
    }
    lines.push("SUMMARY:" + escapeIcsValue(options.subjectName + suffix),
      "LOCATION:" + escapeIcsValue(location), "DESCRIPTION:" + escapeIcsValue(description));
    if (options.reminder1Minutes != null) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:授業",
        "TRIGGER:" + alarmTrigger(options.reminder1Minutes), "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
}

export function combinedCalendar(courses: CourseCalendar[]) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Course Scheduler//JA", "CALSCALE:GREGORIAN"];
  for (const course of courses) appendCourse(lines, course);
  if (!lines.includes("BEGIN:VEVENT")) throw new Error("追加できる授業がありません。配信日の設定を確認してください。");
  lines.push("END:VCALENDAR");
  return new Blob([lines.map(foldLine).join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
}

export function buildScheduleIcsBlob(
  schedule: ScheduleItem[], options: IcsExportOptions, semester: SemesterOption,
  classSlots?: ClassSlot[], year?: number, subject = options.subjectName,
): Blob {
  const slots = options.slots.map((slot, i) => ({
    ...slot, dateStr: slot.dateStr ? legacyDate(slot.dateStr) : undefined, deliveryType: slot.deliveryType ?? classSlots?.[i]?.deliveryType,
  }));
  return combinedCalendar([{ schedule, options: { ...options, slots }, semester, subject,
    year: year ?? schedule[0]?.date.getFullYear() ?? 0 }]);
}

export function exportToICS(
  schedule: ScheduleItem[],
  options: IcsExportOptions,
  semester: SemesterOption,
  filename?: string,
): void {
  const classItems = schedule.filter((item) => !item.isHoliday);
  if (classItems.length === 0) return;

  const baseName = options.subjectName?.trim();
  const defaultFilename = baseName
    ? `${sanitizeFilename(baseName)}.ics`
    : "schedule.ics";
  const finalFilename = filename ?? defaultFilename;

  const blob = buildScheduleIcsBlob(schedule, options, semester);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = finalFilename;
  a.click();
  URL.revokeObjectURL(url);
}

/** YYYY-MM-DD の翌日を YYYYMMDD で返す（終日イベントの DTEND は排他的） */
function nextDayYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const next = new Date(y!, m! - 1, (d ?? 0) + 1);
  const ny = next.getFullYear();
  const nm = String(next.getMonth() + 1).padStart(2, "0");
  const nd = String(next.getDate()).padStart(2, "0");
  return `${ny}${nm}${nd}`;
}

function toYmd(ymd: string): string {
  return ymd.replace(/-/g, "");
}

/** 学年暦 ICS の Blob を生成（ダウンロード頁・デスクトップ共用） */
export function buildCalendarIcsBlob(
  events: CalendarEvent[],
  options: CalendarEventsIcsOptions,
  year: number,
): Blob {
  const includeTypes = new Set(options.includeTypes);
  const onlyNoClass = options.classesHeldFilter === "false";
  const filtered: CalendarEvent[] = [];
  for (const ev of events) {
    const typeOk = ev.type != null ? includeTypes.has(ev.type) : false;
    if (!typeOk) continue;
    if (onlyNoClass && ev.classes_held !== false) continue;
    filtered.push(ev);
  }

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Course Scheduler//JA",
    "CALSCALE:GREGORIAN",
  ];

  const customMemo = options.customMemo?.trim();
  const descriptionFolded = customMemo
    ? "DESCRIPTION:" + escapeIcsValue(customMemo)
    : null;

  if (!filtered.length) throw new Error('対象の学年暦イベントがありません。');
  for (const ev of filtered) {
    if (ev.start != null && ev.end != null) {
      const dtStart = toYmd(ev.start);
      const dtEnd = nextDayYmd(ev.end);
      const uid = eventId(["calendar", year, ev.type ?? "", ev.name, dtStart]);
      lines.push("BEGIN:VEVENT");
      lines.push(`UID:${uid}`);
      lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
      lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
      lines.push(`SUMMARY:${escapeIcsValue(ev.name)}`);
      if (descriptionFolded) {
        lines.push(...descriptionFolded.split("\r\n"));
      }
      if (options.reminderMinutes != null && options.reminderMinutes > 0) {
        lines.push("BEGIN:VALARM");
        lines.push("ACTION:DISPLAY", "DESCRIPTION:学年暦");
        lines.push(`TRIGGER:${alarmTrigger(options.reminderMinutes)}`);
        lines.push("END:VALARM");
      }
      lines.push("END:VEVENT");
    } else {
      for (const dateStr of ev.dates) {
        const dtStart = toYmd(dateStr);
        const dtEnd = nextDayYmd(dateStr);
        const uid = eventId(["calendar", year, ev.type ?? "", ev.name, dtStart]);
        lines.push("BEGIN:VEVENT");
        lines.push(`UID:${uid}`);
        lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
        lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
        lines.push(`SUMMARY:${escapeIcsValue(ev.name)}`);
        if (descriptionFolded) {
          lines.push(...descriptionFolded.split("\r\n"));
        }
        if (options.reminderMinutes != null && options.reminderMinutes > 0) {
          lines.push("BEGIN:VALARM");
          lines.push("ACTION:DISPLAY", "DESCRIPTION:学年暦");
          lines.push(`TRIGGER:${alarmTrigger(options.reminderMinutes)}`);
          lines.push("END:VALARM");
        }
        lines.push("END:VEVENT");
      }
    }
  }

  lines.push("END:VCALENDAR");

  const raw = lines.join("\r\n");
  const folded = raw
    .split("\r\n")
    .map((line) => foldLine(line))
    .join("\r\n");

  return new Blob(["\uFEFF" + folded], {
    type: "text/calendar;charset=utf-8",
  });
}

/** 学年暦イベントを終日 VEVENT として ICS に出力 */
export function exportCalendarEventsToIcs(
  events: CalendarEvent[],
  options: CalendarEventsIcsOptions,
  year: number,
  filename?: string,
): void {
  const blob = buildCalendarIcsBlob(events, options, year);
  const name = filename ?? `学年暦_${year}.ics`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
