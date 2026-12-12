import type { ScheduleItem } from "../types";
import { validResult, failureFor, type YearSettings } from "../stores/settingsStore";
import { combinedCalendar, type CourseCalendar } from "./export";
import { courseOptions, validTimes } from "./icsOptions";
import { dateKey } from "./academicDate";

type Lesson = { name: string; item: ScheduleItem };
type Day = { live: number; demand: number; slots: Map<number, Lesson[]> };

export function overview(year: number, entry: YearSettings) {
  const days = new Map<string, Day>();
  const issues: string[] = [];
  const courses: CourseCalendar[] = [];
  let count = 0;
  if (!entry.subjectList.length) issues.push("この年度に登録された科目がありません。");
  const subjects = entry.subjectList.map(name => {
    const s = entry.subjectSettings[name]!;
    const result = validResult(entry, name);
    const rows = result?.rows ?? [];
    const classes = rows.filter(i => !i.isHoliday);
    const target = s.courseDays;
    let reason = failureFor(entry, name) || (!result
      ? entry.results[name] ? "条件変更・再生成が必要" : "未生成"
      : classes.length < target ? "回数不足" : classes.length > target ? "回数超過" : "");
    const options = courseOptions(name, s.classSlots, result?.manual ? rows : undefined, s.icsExportOptions);
    let excluded = 0;
    for (const [i, item] of classes.entries()) {
      const key = item.dateKey;
      const od = item.deliveryMode === "on-demand";
      const slot = options.slots[result?.manual ? i : item.slotIndex ?? -1];
      if (key < year+"-04-01" || key > (year+1)+"-03-31" || dateKey(item.date) !== key ||
          !slot || !item.deliveryMode || slot.deliveryType !== item.deliveryMode ||
          (!od && (!Number.isInteger(item.period) || item.period! < 1 || item.period! > 7))) {
        reason = "日付・時限・実施方法を確認してください";
        continue;
      }
      if (od && slot.addToCalendar === false) excluded++;
      else if (slot.period === null && !validTimes(slot.customStart,slot.customEnd)) reason = "配信・授業時間が不正です";
      const day = days.get(key) ?? {live:0, demand:0, slots:new Map<number, Lesson[]>()};
      const period = od ? 0 : item.period!;
      const group = day.slots.get(period) ?? [];
      group.push({name,item});
      day.slots.set(period,group);
      if (od) day.demand++;
      else day.live++;
      days.set(key,day);
    }
    if (reason) issues.push(name + " " + reason);
    count += classes.length - excluded;
    courses.push({year,subject:name,options,semester:s.semester,schedule:rows});
    return { name, target, actual: classes.length, reason, excluded, first: classes[0]?.dateKey };
  });
  const conflicts = [];
  for (const date of [...days.keys()].sort()) {
    for (const [period, group] of days.get(date)!.slots) {
      if (period && new Set(group.map(x=>x.name)).size > 1) conflicts.push({date,period,group});
    }
  }
  if (conflicts.length) issues.push("時間割の重複 " + conflicts.length + "件を解消してください。");
  if (!count && !issues.length) issues.push("配信日がすべて除外されています。");
  return { days, subjects, conflicts, issues, courses, draft: !!entry.results[""] };
}

export function batchCalendar(year: number, entry: YearSettings) {
  const result = overview(year,entry);
  if (result.issues.length) throw new Error(result.issues.join("\n"));
  return combinedCalendar(result.courses);
}
