import type {
  CalendarData,
  YearData,
  CalendarEvent,
  CalendarEventType,
} from "../types";

// YAMLファイルのデータ構造
interface YamlSemester {
  start: string;
  end: string;
}

interface YamlEvent {
  name: string;
  date?: string;
  start?: string;
  end?: string;
  /** national_holiday | school_holiday | academic | event | vacation */
  type: CalendarEventType;
  /** true: 授業実施日, false: 休講 */
  classes_held: boolean;
}

interface YamlYearData {
  year: number;
  created_at?: string;
  updated_at?: string;
  semesters: {
    [key: string]: YamlSemester;
  };
  events: YamlEvent[];
}

import { dateRange, parseDate, semesterName, semesters as requiredTerms } from "./academicDate";

function ensureDateString(value: unknown): string {
  const key = value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
  parseDate(key);
  return key;
}

function convertYamlYearData(yamlData: YamlYearData): YearData {
  const semesters: { [key: string]: [string, string] } = {};
  for (const [key, value] of Object.entries(yamlData.semesters)) {
    // YAMLパーサーが日付をDateオブジェクトとして解析する可能性があるため、文字列に変換
    const start = ensureDateString(value.start);
    const end = ensureDateString(value.end);
    const term = semesterName(key);
    const previous = semesters[term];
    if (start > end || (previous && (previous[0] !== start || previous[1] !== end)))
      throw new Error(yamlData.year + "年度の期間が不正です: " + term);
    semesters[term] = [start, end];
  }

  const missing = requiredTerms.filter(name => !semesters[name]);
  if (missing.length) throw new Error(yamlData.year + "年度の期間がありません: " + missing.join("、"));

  // classes_held === false のイベントのみ休講日（nonClassDays）に追加。type の vacation は「长期休暇」の意味
  const nonClassDays: CalendarEvent[] = [];
  // 全イベント（休講・授業日とも）。学年暦 ICS 出力用
  const allEvents: CalendarEvent[] = [];
  for (const event of yamlData.events) {
    let dates: string[];
    let start: string | undefined;
    let end: string | undefined;
    if (typeof event.classes_held !== "boolean" ||
        !["academic","school_holiday","national_holiday","event","vacation"].includes(event.type))
      throw new Error(yamlData.year + "年度のイベント設定が不正です: " + event.name);
    if (event.date && !event.start && !event.end) {
      const dateStr = ensureDateString(event.date);
      dates = [dateStr];
    } else if (!event.date && event.start && event.end) {
      const startStr = ensureDateString(event.start);
      const endStr = ensureDateString(event.end);
      dates = dateRange(startStr, endStr);
      start = startStr;
      end = endStr;
    } else {
      throw new Error("イベントの日付が不正です: " + event.name);
    }

    const calendarEvent: CalendarEvent = {
      name: event.name,
      dates,
      start,
      end,
      type: event.type,
      classes_held: event.classes_held,
    };
    allEvents.push(calendarEvent);
    if (event.classes_held === true) continue;
    nonClassDays.push(calendarEvent);
  }

  return {
    year: yamlData.year,
    createdAt: yamlData.created_at && ensureDateString(yamlData.created_at),
    updatedAt: yamlData.updated_at && ensureDateString(yamlData.updated_at),
    semesters,
    vacations: nonClassDays,
    events: allEvents,
  };
}

export function convertYamlToCalendarData(
  yamlDataArray: YamlYearData[],
  onInvalid?: (message: string) => void,
): CalendarData {
  const years: { [year: string]: YearData } = {};

  // 各 YAML データから year フィールドを読み込んで、それをキーとして使用
  for (const yamlData of yamlDataArray) {
    const yearStr = String(yamlData.year);
    // 同じ年度のデータが既に存在する場合は警告を出力（後から読み込まれたものが優先される）
    if (years[yearStr]) {
      console.warn(
        `警告: 年度 ${yearStr} のデータが重複しています。後から読み込まれたデータで上書きされます。`,
      );
    }
    try {
      years[yearStr] = convertYamlYearData(yamlData);
    } catch (error) {
      const message = yearStr + "年度: " + (error as Error).message;
      if (!onInvalid) throw new Error(message);
      onInvalid(message);
    }
  }

  return { years };
}
