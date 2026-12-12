import type {
  CalendarData,
  YearData,
  ScheduleItem,
} from "../types";
import type {
  ScheduleIcsPayload,
  CalendarIcsPayload,
  IcsPayload,
} from "./icsPayload";
import { generateSchedule } from "./scheduleGenerator";
import {
  buildScheduleIcsBlob,
  buildCalendarIcsBlob,
  sanitizeFilename,
} from "./export";

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * ペイロードとカレンダーデータから ICS blob を構築し、ダウンロードを実行する。
 * MainApp の download-ics ハンドラで使用。ペイロードとカレンダーデータから ICS を構築しダウンロードする。
 */
export function downloadIcsFromPayload(
  payload: IcsPayload,
  calendarData: CalendarData | null
): boolean {
  if (!calendarData) return false;

  if (payload.type === "schedule") {
    const p = payload as ScheduleIcsPayload;
    const yearData = calendarData.years[String(p.year)];
    if (!yearData) return false;
    const dated = p.icsExportOptions.slots[0]?.dateStr != null;
    const period = yearData.semesters[p.semester];
    if (!period || (dated && p.icsExportOptions.slots.some(s => !s.dateStr || s.dateStr < period[0] || s.dateStr > period[1])))
      throw new Error("対象学期の日付を確認してください。");
    const schedule = p.localSchedule ?? (dated ? [] :
      generateSchedule(yearData, p.semester, p.courseDays, p.classSlots));
    if (!dated && p.snapshot &&
        JSON.stringify(p.snapshot) !== JSON.stringify(schedule.map(i => i.dateKey + "/" + (i.slotIndex ?? "-"))))
      throw new Error("学年暦が変更されたため、もう一度日程を生成してください。");
    const blob = buildScheduleIcsBlob(
      schedule,
      p.icsExportOptions,
      p.semester,
      p.classSlots, p.year, p.subject,
    );

    const name = p.icsExportOptions.subjectName?.trim()
      ? `${sanitizeFilename(p.icsExportOptions.subjectName)}.ics`
      : "schedule.ics";

    triggerDownload(blob, name);
    return true;
  } else {
    const p = payload as CalendarIcsPayload;
    const yearData = calendarData.years[String(p.year)] as YearData | undefined;
    const events = yearData?.events ?? [];

    const blob = buildCalendarIcsBlob(
      events,
      p.calendarIcsOptions,
      p.year
    );

    triggerDownload(blob, `学年暦_${p.year}.ics`);
    return true;
  }
}
