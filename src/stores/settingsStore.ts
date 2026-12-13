import type { ScheduleItem } from "../types";
import { semesterName, isIntensive, legacyDate } from "../utils/academicDate";
import { validTimes } from "../utils/icsOptions";
import { defineStore } from "pinia";
import type {
  SubjectSettings,
  SettingsExport,
  CalendarEventsIcsOptions,
} from "../types";
import {
  defaultSubjectSettings,
  migrateSubjectSettingsV1ToV2,
  SETTINGS_EXPORT_VERSION,
} from "../types";

const DEFAULT_EXPORT_FILENAME = "授業スケジュールジェネレーター設定.json";

function cloneSubjectSettings(s: SubjectSettings): SubjectSettings {
  return {
    ...s,
    classSlots: s.classSlots.map((slot) => ({ ...slot })),
    icsExportOptions: s.icsExportOptions
      ? {
          ...s.icsExportOptions,
          slots: s.icsExportOptions.slots.map((slot) => ({ ...slot })),
        }
      : undefined,
  };
}

/** v1 形式の SubjectSettings を v2（classSlots）に変換 */
function ensureSubjectSettingsV2(
  s: Record<string, unknown>,
): SubjectSettings | null {
  if (!s || typeof s.semester !== "string") return null;
  const hasClassSlots =
    Array.isArray(s.classSlots) && s.classSlots.length > 0;
  if (hasClassSlots) {
    return s as unknown as SubjectSettings;
  }
  const days = s.selectedDaysOfWeek;
  if (!Array.isArray(days)) return null;
  const classSlots = migrateSubjectSettingsV1ToV2({
    selectedDaysOfWeek: days as number[],
    deliveryModes: s.deliveryModes as Record<number, string> | undefined,
    classesPerWeek: s.classesPerWeek as number | undefined,
  });
  const base = defaultSubjectSettings();
  return {
    ...base,
    ...s,
    classSlots,
  } as SubjectSettings;
}

export interface CourseResult {
  signature: string;
  rows: ScheduleItem[];
  manual: boolean;
}

function emptyYear() {
  const subjectSettings: Record<string, SubjectSettings> = Object.create(null);
  subjectSettings[""] = defaultSubjectSettings();
  return {
    subjectList: [] as string[],
    registeredSubjects: [] as string[],
    currentSubject: "",
    subjectSettings,
    failures: Object.create(null) as Record<string, { signature: string; message: string }>,
    results: Object.create(null) as Record<string, CourseResult>,
    calendarIcsOptions: null as CalendarEventsIcsOptions | null,
  };
}
export type YearSettings = ReturnType<typeof emptyYear>;

export function signature(s: SubjectSettings) {
  return JSON.stringify([s.semester, s.courseDays, isIntensive(s.semester) ? null :
    s.classSlots.map(slot => [slot.dayOfWeek, slot.deliveryType, slot.period])]);
}

export function failureFor(year: YearSettings, name: string) {
  const failed = year.failures[name];
  const settings = year.subjectSettings[name];
  return failed && settings && failed.signature === signature(settings) ? failed.message : "";
}

export function validResult(year: YearSettings, name: string) {
  if (failureFor(year, name)) return undefined;
  const result = year.results[name];
  const settings = year.subjectSettings[name];
  return result && settings && result.signature === signature(settings) ? result : undefined;
}

function checkSubject(s: SubjectSettings | null, name: string) {
  function invalid(field: string): never {
    throw new Error((name || "空") + " の設定が不正です: " + field);
  }
  if (!s) return invalid("科目");
  try { s.semester = semesterName(s.semester); } catch { invalid("学期"); }
  if (![7,14].includes(s.courseDays)) invalid("授業回数");
  if (![1,2].includes(s.classesPerWeek) || s.classSlots.length !== s.classesPerWeek)
    invalid("週の回数");
  const modes = ["face-to-face", "online", "on-demand"];
  const periods = new Set<string>();
  for (const slot of s.classSlots) {
    if (!slot || !modes.includes(slot.deliveryType)) invalid("実施方法");
    if (!Number.isInteger(slot.dayOfWeek) || slot.dayOfWeek < 0 || slot.dayOfWeek > 6) invalid("曜日");
    if (slot.deliveryType === "on-demand") {
      delete slot.period;
      continue;
    }
    if (!slot.period || !Number.isInteger(slot.period) || slot.period < 1 || slot.period > 7) invalid("時限");
    const key = slot.dayOfWeek + "/" + slot.period;
    if (periods.has(key) && !isIntensive(s.semester)) invalid("時限の重複");
    periods.add(key);
  }
  const opt = s.icsExportOptions;
  if (opt != null) {
    if ((opt.addDeliveryToSummary != null && typeof opt.addDeliveryToSummary !== "boolean") || !Array.isArray(opt.slots) || !opt.slots.length || typeof opt.subjectName !== "string" ||
        (opt.customMemo != null && typeof opt.customMemo !== "string") ||
        (opt.reminder1Minutes != null && ![5,15,30,60,120,1440,2880].includes(opt.reminder1Minutes)))
      invalid("カレンダー設定");
    for (const slot of opt.slots) {
      if (!slot || !Number.isInteger(slot.dayOfWeek) || slot.dayOfWeek < 0 || slot.dayOfWeek > 6 ||
          (slot.sourceKey != null && typeof slot.sourceKey !== "string") ||
          [slot.addToCalendar,slot.odAllDay].some(v => v != null && typeof v !== "boolean") ||
          typeof slot.room !== "string" || (slot.deliveryType && !modes.includes(slot.deliveryType)) ||
          (slot.period === null ? !validTimes(slot.customStart, slot.customEnd) :
            !Number.isInteger(slot.period) || slot.period < 1 || slot.period > 7)) invalid("カレンダー時限");
      if (slot.dateStr != null) {
        try { slot.dateStr = legacyDate(slot.dateStr); } catch { invalid("授業日"); }
      }
    }
  }
  return cloneSubjectSettings(s);
}

function parseSettings(json: string, currentYear: number, available: number[]) {
  const d = JSON.parse(json) as SettingsExport;
  if (!d || ![1, SETTINGS_EXPORT_VERSION].includes(d.version)) throw new Error("未対応の設定ファイルです。");
  const year = d.selectedYear === undefined ? currentYear : d.selectedYear;
  if (!available.includes(year)) throw new Error("対象年度の学年暦がありません: " + year);
  if (!Array.isArray(d.subjectList) || new Set(d.subjectList).size !== d.subjectList.length ||
      d.subjectList.some(name => typeof name !== "string" || !name.trim() || name !== name.trim()) ||
      (d.currentSubject !== "" && !d.subjectList.includes(d.currentSubject)) ||
      !d.subjectSettings || typeof d.subjectSettings !== "object" || Array.isArray(d.subjectSettings))
    throw new Error("科目一覧が不正です。");
  const entry = emptyYear();
  entry.subjectList = d.subjectList;
  if (d.registeredSubjects !== undefined && (!Array.isArray(d.registeredSubjects) ||
      new Set(d.registeredSubjects).size !== d.registeredSubjects.length ||
      d.registeredSubjects.some(name => !d.subjectList.includes(name)))) {
    throw new Error("時間割の登録科目が不正です。");
  }
  entry.registeredSubjects = d.registeredSubjects ?? [...d.subjectList];
  entry.currentSubject = d.currentSubject;
  for (const name of [...d.subjectList, ""]) {
    if (!Object.prototype.hasOwnProperty.call(d.subjectSettings, name)) {
      if (!name) continue;
      throw new Error(name + " の設定がありません。");
    }
    const raw = d.subjectSettings[name] as unknown as Record<string, unknown>;
    if (d.version === 2 && (!Array.isArray(raw?.classSlots) || !raw.classSlots.length))
      throw new Error((name || "空") + " の設定が不正です: 授業枠");
    entry.subjectSettings[name] = checkSubject(ensureSubjectSettingsV2(raw), name);
  }
  const calendar = d.calendarIcsOptions;
  if (calendar != null) {
    const types = ["national_holiday","school_holiday","academic","event","vacation"];
    if (!Array.isArray(calendar.includeTypes) || calendar.includeTypes.some(t => !types.includes(t)) ||
        !["false","both"].includes(calendar.classesHeldFilter) ||
        (calendar.reminderMinutes != null && ![1440,2880].includes(calendar.reminderMinutes)) ||
        (calendar.customMemo != null && typeof calendar.customMemo !== "string"))
      throw new Error("学年暦の出力設定が不正です。");
    entry.calendarIcsOptions = calendar;
  }
  return { year, entry };
}

export const useSettingsStore = defineStore("settings", {
  state: () => ({
    selectedYear: 0,
    years: { 0: emptyYear() } as Record<number, YearSettings>,
  }),
  getters: {
    active: state => state.years[state.selectedYear]!,
    subjectList(): string[] { return this.active.subjectList; },
    currentSubject(): string { return this.active.currentSubject; },
    subjectSettings(): YearSettings["subjectSettings"] { return this.active.subjectSettings; },
    calendarIcsOptions(): CalendarEventsIcsOptions | null { return this.active.calendarIcsOptions; },
    currentSubjectSettings(): SubjectSettings { return this.subjectSettings[this.currentSubject]!; },
    result(): CourseResult | undefined { return validResult(this.active, this.currentSubject); },
  },
  actions: {
    selectYear(year: number) {
      this.years[year] ??= emptyYear();
      this.selectedYear = year;
    },
    failSchedule(message: string) {
      this.active.failures[this.currentSubject] = { signature: signature(this.currentSubjectSettings), message };
    },
    saveSchedule(rows: ScheduleItem[]) {
      delete this.active.failures[this.currentSubject];
      const s = this.currentSubjectSettings;
      this.active.results[this.currentSubject] = { rows, signature: signature(s), manual: isIntensive(s.semester) };
    },
    setCurrentSubject(name: string) {
      if (this.subjectSettings[name]) this.active.currentSubject = name;
    },
    addSubject(name: string) {
      const key = name.trim();
      if (!key || this.subjectList.includes(key)) return this.setCurrentSubject(key);
      const s = cloneSubjectSettings(this.currentSubjectSettings);
      this.subjectList.push(key);
      if (this.currentSubject === "") {
        const draft = this.active.results[""];
        if (draft) this.active.results[key] = draft;
        delete this.active.results[""];
        const failure = this.active.failures[""];
        if (failure) this.active.failures[key] = failure;
        delete this.active.failures[""];
        this.subjectSettings[""] = defaultSubjectSettings();
        if (s.icsExportOptions) s.icsExportOptions.subjectName = key;
      } else {
        delete s.icsExportOptions;
      }
      this.subjectSettings[key] = s;
      this.active.currentSubject = key;
    },
    registerCurrentSubject() {
      const name = this.currentSubject;
      if (!name || this.active.registeredSubjects.includes(name)) return;
      this.active.registeredSubjects.push(name);
    },
    removeSubject(name: string) {
      if (!name || !this.subjectList.includes(name)) return;
      if (this.currentSubject === name) this.active.currentSubject = "";
      this.active.subjectList = this.subjectList.filter(s => s !== name);
      this.active.registeredSubjects = this.active.registeredSubjects.filter(subject => subject !== name);
      delete this.subjectSettings[name];
      delete this.active.results[name];
      delete this.active.failures[name];
    },
    patchCurrentSubjectSettings(partial: Partial<SubjectSettings>) {
      this.subjectSettings[this.currentSubject] = { ...this.currentSubjectSettings, ...partial };
    },
    setCalendarIcsOptions(options: CalendarEventsIcsOptions) {
      this.active.calendarIcsOptions = { ...options };
    },

    exportToJson() {
      const payload: SettingsExport = {
        version: SETTINGS_EXPORT_VERSION,
        subjectList: [...this.subjectList],
        registeredSubjects: [...this.active.registeredSubjects],
        currentSubject: this.currentSubject,
        subjectSettings: Object.create(null) as Record<string, SubjectSettings>,
        calendarIcsOptions: this.calendarIcsOptions
          ? { ...this.calendarIcsOptions }
          : null,
        selectedYear: this.selectedYear,
      };
      for (const key of Object.keys(this.subjectSettings)) {
        const settings = this.subjectSettings[key];
        if (settings !== undefined) {
          payload.subjectSettings[key] = cloneSubjectSettings(settings);
        }
      }
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = DEFAULT_EXPORT_FILENAME;
      a.click();
      URL.revokeObjectURL(url);
    },

    importFromJson(json: string, available: number[], approve: (year: number, names: string[]) => boolean) {
      try {
        const { year, entry } = parseSettings(json, this.selectedYear, available);
        if (!approve(year, entry.subjectList)) return { success: false };
        this.years[year] = entry;
        this.selectedYear = year;
        return { success: true };
      } catch (error) {
        return { success: false, error: (error as Error).message };
      }
    },
  },
});
