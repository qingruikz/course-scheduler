import type { ClassSlot, ScheduleItem, IcsExportOptions, IcsSlot } from "../types";
import { legacyDate } from "./academicDate";

export function validTimes(start?: string, end?: string) {
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  return !!start && !!end && clock.test(start) && clock.test(end) && start < end;
}

export function courseOptions(
  subject: string, weekly: ClassSlot[], intensive?: ScheduleItem[], saved?: IcsExportOptions,
): IcsExportOptions {
  const source = intensive ? intensive.filter(i => !i.isHoliday).map(i => ({
    dayOfWeek: i.date.getDay() as ClassSlot["dayOfWeek"], deliveryType: i.deliveryMode!,
    period: i.period, dateStr: i.dateKey,
  })) : weekly.map(s => ({ ...s, dateStr: undefined }));
  const used = new Set<number>();
  const slots: IcsSlot[] = source.map(s => {
    const od = s.deliveryType === "on-demand";
    const identity = [s.dateStr ?? s.dayOfWeek, s.deliveryType, od ? "" : s.period].join("/");
    const n = saved?.slots.findIndex((old, index) => {
      if (used.has(index)) return false;
      if (old.sourceKey) return old.sourceKey === identity;
      if (old.deliveryType && old.deliveryType !== s.deliveryType) return false;
      const date = old.dateStr ? legacyDate(old.dateStr) : undefined;
      return date === s.dateStr && (date != null || old.dayOfWeek === s.dayOfWeek)
        && (od || old.period === s.period || old.period === null);
    }) ?? -1;
    const prev = saved?.slots[n];
    if (prev) used.add(n);
    return {
      ...prev, sourceKey: identity, dayOfWeek: s.dayOfWeek, dateStr: s.dateStr,
      deliveryType: s.deliveryType, period: prev ? prev.period : od ? 1 : s.period ?? null,
      room: prev?.room ?? (s.deliveryType === "online" ? "オンライン" : ""),
      ...(od ? { addToCalendar: prev?.addToCalendar !== false } : {}),
    };
  });
  return {
    ...saved, slots, subjectName: saved?.subjectName ?? subject,
    reminder1Minutes: saved?.reminder1Minutes === undefined ? 1440 : saved.reminder1Minutes,
    addDeliveryToSummary: saved?.addDeliveryToSummary ?? new Set(slots.map(s => s.deliveryType)).size > 1,
  };
}
