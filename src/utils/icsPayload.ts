import { isIntensive, legacyDate, semesterName } from "./academicDate";
import pako from "pako";
import type {
  SemesterOption,
  CourseDays,
  ClassesPerWeek,
  ClassSlot,
  DayOfWeek,
  DeliveryMode,
  IcsExportOptions,
  CalendarEventsIcsOptions,
  ScheduleItem,
} from "../types";

/** URL に載せる科目 ICS 用ペイロード */
export interface ScheduleIcsPayload {
  type: "schedule";
  subject?: string;
  snapshot?: string[];
  localSchedule?: ScheduleItem[];
  year: number;
  semester: SemesterOption;
  courseDays: CourseDays;
  classesPerWeek: ClassesPerWeek;
  classSlots: ClassSlot[];
  icsExportOptions: IcsExportOptions;
  /** 集中授業時: 実際の授業日程。ICS はこの日付と slots（各 dateStr）に基づき 1 件 1 イベントで出力 */
  intensiveSchedule?: ScheduleItem[];
}

/** URL に載せる学年暦 ICS 用ペイロード */
export interface CalendarIcsPayload {
  type: "calendar";
  year: number;
  calendarIcsOptions: CalendarEventsIcsOptions;
}

export type IcsPayload = ScheduleIcsPayload | CalendarIcsPayload;

/** 文字列を base64url にエンコード（UTF-8 対応） */
function base64UrlEncode(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** base64url を UTF-8 文字列にデコード */
function base64UrlDecode(str: string): string {
  return new TextDecoder().decode(base64UrlDecodeToBytes(str));
}

/** base64url をバイナリとしてデコード */
function base64UrlDecodeToBytes(str: string): Uint8Array {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4;
  const padded = pad ? base64 + "=".repeat(4 - pad) : base64;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** バイナリを base64url にエンコード */
function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function normalizeSchedulePayloadForUrl(p: ScheduleIcsPayload): ScheduleIcsPayload {
  const slots = p.icsExportOptions?.slots?.map((slot) => {
    const dateStr = slot.dateStr ? legacyDate(slot.dateStr) : undefined;
    return { ...slot, dateStr };
  }) ?? [];
  const icsExportOptions = { ...p.icsExportOptions, slots };
  const { intensiveSchedule: _, localSchedule: _local, ...rest } = p;
  return { ...rest, icsExportOptions };
}

/** 圧縮付き q のプレフィックス。先頭がこれなら base64url → inflate → JSON */
const COMPRESSED_PREFIX = "z";

/** JSON を deflate 圧縮して base64url にエンコード。先頭に "z" を付与。schedule の場合は dateStr を ISO にし intensiveSchedule を省略して短縮 */
export function encodePayload(payload: IcsPayload): string {
  const toEncode =
    payload.type === "schedule"
      ? normalizeSchedulePayloadForUrl(payload)
      : payload;
  const jsonStr = JSON.stringify(toEncode);
  const compressed = pako.deflate(jsonStr);
  return COMPRESSED_PREFIX + base64UrlEncodeBytes(compressed);
}

/** v1 形式の schedule ペイロードを classSlots に変換 */
function migrateSchedulePayloadToV2(d: unknown): ScheduleIcsPayload {
  const p = d as Record<string, unknown>;
  if (Array.isArray(p.classSlots) && p.classSlots.length > 0) {
    return d as ScheduleIcsPayload;
  }
  const days = (p.selectedDaysOfWeek ?? [1]) as DayOfWeek[];
  const modes = (p.deliveryModes ?? {}) as Record<DayOfWeek, DeliveryMode>;
  const perWeek = (p.classesPerWeek ?? 1) as ClassesPerWeek;
  const classSlots: ClassSlot[] = days.slice(0, perWeek).map((dow) => ({
    deliveryType: (modes[dow] ?? "face-to-face") as DeliveryMode,
    dayOfWeek: dow,
    period: 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7,
  }));
  return { ...p, classSlots } as ScheduleIcsPayload;
}

/** base64url をデコードしてペイロードを返す。先頭 "z" の場合は deflate 解凍。不正な場合は null */
export function decodePayload(q: string): IcsPayload | null {
  try {
    let json: string;
    if (q.startsWith(COMPRESSED_PREFIX)) {
      const bytes = base64UrlDecodeToBytes(q.slice(COMPRESSED_PREFIX.length));
      json = pako.inflate(bytes, { to: "string" });
    } else {
      json = base64UrlDecode(q);
    }
    const data = JSON.parse(json) as unknown;
    if (!data || typeof data !== "object") return null;
    const version = (data as {version?: number}).version;
    if (version !== undefined && version !== 1 && version !== 2) return null;
    const type = (data as { type?: string }).type;
    if (type === "schedule") {
      const p = migrateSchedulePayloadToV2(data);
      p.semester = semesterName(p.semester);
      delete p.localSchedule;
      if (!Array.isArray(p.icsExportOptions?.slots) || !p.icsExportOptions.slots.length ||
          ![7,14].includes(p.courseDays) || !Number.isInteger(p.year)) return null;
      if (typeof p.icsExportOptions.subjectName !== "string" || !p.icsExportOptions.subjectName.trim()
          || ![1,2].includes(p.classesPerWeek) || p.classSlots.length !== p.classesPerWeek
          || p.classSlots.some(s => !s || !Number.isInteger(s.dayOfWeek) || s.dayOfWeek < 0 || s.dayOfWeek > 6 ||
            !["online","on-demand","face-to-face"].includes(s.deliveryType))) return null;
      const opts = p.icsExportOptions;
      if ((opts.customMemo != null && typeof opts.customMemo !== "string") ||
          (opts.reminder1Minutes != null && ![5,15,30,60,120,1440,2880].includes(opts.reminder1Minutes)) ||
          opts.slots.some(s => !s || (s.room != null && typeof s.room !== "string") ||
            (s.period !== null && (!Number.isInteger(s.period) || s.period < 1 || s.period > 7)) ||
            (s.deliveryType && !["face-to-face","online","on-demand"].includes(s.deliveryType)))) return null;
      if (!isIntensive(p.semester) && p.icsExportOptions.slots.length !== p.classSlots.length) return null;
      if (p.icsExportOptions.slots.some((s,i) => !s || isIntensive(p.semester) !== !!s.dateStr ||
          (!isIntensive(p.semester) && s.dayOfWeek !== p.classSlots[i]?.dayOfWeek))) return null;
      return normalizeSchedulePayloadForUrl(p);
    }
    const calendar = data as CalendarIcsPayload;
    if (type === "calendar" && Number.isInteger(calendar.year) &&
        ["false","both"].includes(calendar.calendarIcsOptions?.classesHeldFilter) &&
        Array.isArray(calendar.calendarIcsOptions?.includeTypes) && calendar.calendarIcsOptions.includeTypes.length)
      return data as CalendarIcsPayload;
    return null;
  } catch {
    return null;
  }
}
