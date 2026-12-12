<template>
  <div class="official-calendar-view">
    <h3>カレンダー表示（学年暦背景）</h3>
    <div class="calendars-scroll">
      <div
        class="calendars-grid"
        :class="{ 'calendars-grid-single': !twoColumns }"
      >
        <template v-for="month in reorderedMonths" :key="month.key">
          <div v-if="getMonthLayout(month.month)" class="official-month-card">
            <!-- 曜日は背景画像の上に表示（画像自体に曜日行なし） -->
            <div
              class="official-weekdays-row"
              :style="weekdaysRowStyle(month.month)"
            >
              <div v-for="day in weekdays" :key="day" class="official-weekday">
                {{ day }}
              </div>
            </div>
            <div
              class="official-month-background"
              :style="monthCardStyle(month.month)"
            >
              <div
                class="official-grid-overlay"
                :style="gridOverlayStyle(month.month)"
              >
                <div
                  class="official-grid-inner"
                  :style="gridInnerStyle(month.month)"
                >
                  <div
                    v-for="(day, index) in visibleDays(month)"
                    :key="index"
                    :class="[
                      'official-day-cell',
                      {
                        highlighted:
                          showMarkers && day.isHighlighted && !day.isHoliday,
                      },
                      { holiday: showMarkers && day.isHoliday },
                      {
                        'day-clickable': enableDayClick && day.day > 0,
                      },
                    ]"
                    :title="
                      day.dayDisplayInfo
                        ? day.dayDisplayInfo.isHoliday
                          ? `（休講）${day.dayDisplayInfo.reason ?? ''}`
                          : day.dayDisplayInfo.delivery
                        : ''
                    "
                    @click="
                      enableDayClick && day.day > 0
                        ? emit('day-click', dayClickDate(month, day))
                        : undefined
                    "
                  >
                    <template v-if="day.day > 0">
                      <span class="official-day-date">{{
                        formatDayDate(day, month)
                      }}</span>
                      <div
                        v-if="showMarkers && day.dayDisplayInfo"
                        class="official-day-marker"
                        :class="{
                          'marker-holiday': day.dayDisplayInfo.isHoliday,
                          'marker-class': !day.dayDisplayInfo.isHoliday,
                        }"
                      >
                        <template v-if="day.dayDisplayInfo.isHoliday">
                        </template>
                        <template v-else>
                          <DeliveryIcon
                            v-for="mode in day.dayDisplayInfo.modes" :key="mode" :mode="mode"
                            :size="14"
                            class="marker-icon"
                          />
                          <span class="marker-text marker-class-number">{{
                            day.dayDisplayInfo.classNumberDisplay
                          }}</span>
                        </template>
                      </div>
                    </template>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-else class="official-month-placeholder" :key="month.key">
            <span>{{ month.year }}年{{ month.month }}月（公式配置なし）</span>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ScheduleItem, CalendarLayout, MonthLayout } from "../types";
import DeliveryIcon from "./DeliveryIcon.vue";
import { formatDateShort } from "../utils/scheduleGenerator";
import { getDayDisplayInfo, calendarIndex, monthRange, orderMonths } from "../utils/scheduleDisplay";
import { parseDate } from "../utils/academicDate";

const props = withDefaults(
  defineProps<{
    schedule: ScheduleItem[];
    layout: CalendarLayout | null;
    twoColumns?: boolean;
    showMarkers?: boolean;
    /** スケジュールが空のとき表示する期間（集中授業モードでカレンダーを表示する用） */
    emptyDisplayRange?: { start: string; end: string } | null;
    /** 対象学期のみ表示（false で当年度全体を表示） */
    limitToSemester?: boolean;
    /** 集中授業モードで日付クリックを有効にする */
    enableDayClick?: boolean;
  }>(),
  {
    twoColumns: true,
    showMarkers: true,
    emptyDisplayRange: null,
    limitToSemester: true,
    enableDayClick: false,
  },
);

const emit = defineEmits<{
  (e: "day-click", date: Date): void;
}>();

const weekdays = ["日", "月", "火", "水", "木", "金", "土"];

const displayedMonths = computed(() => {
  const range = monthRange(props.layout?.year, props.limitToSemester, props.schedule, props.emptyDisplayRange);
  if (!range) return [];
  const { minDate, endYear, endMonth } = range;
  const cell = calendarIndex(props.schedule);
  type DayCell = {
    day: number;
    dateStr?: string;
    isHighlighted: boolean;
    isHoliday: boolean;
    holidayReason?: string;
    scheduleInfo?: ScheduleItem[];
    dayDisplayInfo?: ReturnType<typeof getDayDisplayInfo>;
  };
  const months: Array<{
    key: string;
    year: number;
    month: number;
    days: DayCell[];
  }> = [];
  let currentYear = minDate.getFullYear();
  let currentMonth = minDate.getMonth();

  while (
    currentYear < endYear ||
    (currentYear === endYear && currentMonth <= endMonth)
  ) {
    const year = currentYear;
    const month = currentMonth;
    const ml = props.layout?.months[String(month + 1)];
    const days: DayCell[] = [];

    if (
      ml &&
      ml.leadingBlanks != null &&
      ml.firstCellDate
    ) {
      const totalCells = 7 * (ml.rowCount ?? 5);
      const leadingBlanks = Math.max(0, Math.min(6, ml.leadingBlanks));
      const trailingBlanks = Math.max(0, Math.min(6, ml.trailingBlanks ?? 0));
      const firstDate = parseDate(ml.firstCellDate);
      for (let i = 0; i < totalCells; i++) {
        if (i < leadingBlanks || i >= totalCells - trailingBlanks) {
          days.push({ day: 0, isHighlighted: false, isHoliday: false });
        } else {
          const d = new Date(firstDate);
          d.setDate(d.getDate() + (i - leadingBlanks));
          const dateStr = formatDateShort(d);
          days.push(cell(d.getDate(), dateStr));
        }
      }
    } else {
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0);
      const firstDayOfWeek = firstDay.getDay();
      for (let i = 0; i < firstDayOfWeek; i++) {
        days.push({ day: 0, isHighlighted: false, isHoliday: false });
      }
      for (let day = 1; day <= lastDay.getDate(); day++) {
        const date = new Date(year, month, day);
        const dateStr = formatDateShort(date);
        days.push(cell(day, dateStr));
      }
    }
    months.push({
      key: `${year}-${month}`,
      year,
      month: month + 1,
      days,
    });
    if (currentMonth === 11) {
      currentMonth = 0;
      currentYear++;
    } else {
      currentMonth++;
    }
  }


  return months;
});

/** グリッド表示用：上→下、左→右の順（列優先）に並べ替え */
const reorderedMonths = computed(() => orderMonths(displayedMonths.value, props.twoColumns));

function getMonthLayout(month: number): MonthLayout | undefined {
  return props.layout?.months[String(month)];
}

function visibleDays(month: {
  year: number;
  month: number;
  days: Array<{
    day: number;
    isHighlighted: boolean;
    isHoliday: boolean;
    holidayReason?: string;
    scheduleInfo?: ScheduleItem[];
    dayDisplayInfo?: ReturnType<typeof getDayDisplayInfo>;
  }>;
}) {
  const ml = getMonthLayout(month.month);
  const rowCount = ml?.rowCount ?? 5;
  const n = 7 * rowCount;
  return month.days.slice(0, n);
}

function dayClickDate(
  month: { year: number; month: number },
  day: { day: number; dateStr?: string },
): Date {
  if (day.dateStr) return parseDate(day.dateStr);
  return new Date(month.year, month.month - 1, day.day);
}

/** セル表示用：YYYY/M/D 形式（例: 2026/4/29） */
function formatDayDate(
  day: { day: number; dateStr?: string },
  month: { year: number; month: number },
): string {
  if (day.dateStr) {
    const [y, m, d] = day.dateStr.split("-").map(Number);
    return `${y}/${m}/${d}`;
  }
  return `${month.year}/${month.month}/${day.day}`;
}

declare const __CALENDAR_IMAGES__: Record<string, string>;
const baseUrl = import.meta.env.BASE_URL || "/";

/** 画像全体のアスペクト比（幅/高さ）。未指定時は A4 縦（210/297）を仮定。 */
const DEFAULT_IMAGE_ASPECT_RATIO = 210 / 297;

function monthCardStyle(month: number) {
  const ml = getMonthLayout(month);
  if (!ml || !props.layout) return {};
  const b = ml.monthBox;
  const imgPath = props.layout.images[ml.imageId];
  if (!imgPath) return {};
  const url = __CALENDAR_IMAGES__[imgPath] ?? (imgPath.startsWith("http") ? imgPath : baseUrl + imgPath);
  const sizeX = 100 / b.width;
  const sizeY = 100 / b.height;
  // CSS: offset = (container - image) * (percent/100)。画像上の (x,y) を容器の (0,0) に合わせる => percent = -100*x/(width-1) 等
  const posX = b.width !== 1 ? (-100 * b.x) / (b.width - 1) : 0;
  const posY = b.height !== 1 ? (-100 * b.y) / (b.height - 1) : 0;
  // monthBox は画像上の正規化座標なので、表示アスペクト比 = (width/height) * 画像のアスペクト比
  const imageAspect =
    props.layout.imageAspectRatio ?? DEFAULT_IMAGE_ASPECT_RATIO;
  const aspectRatio = (b.width / b.height) * imageAspect;
  return {
    backgroundImage: `url(${url})`,
    backgroundSize: `${sizeX}% ${sizeY}%`,
    backgroundPosition: `${posX}% ${posY}%`,
    aspectRatio: String(aspectRatio),
  };
}

function weekdaysRowStyle(month: number) {
  const ml = getMonthLayout(month);
  if (!ml) return {};
  const g = ml.gridOffset;
  return {
    paddingLeft: `${g.paddingLeft * 100}%`,
    paddingRight: `${g.paddingRight * 100}%`,
  };
}

function gridOverlayStyle(month: number) {
  const ml = getMonthLayout(month);
  if (!ml) return {};
  const g = ml.gridOffset;
  return {
    left: `${g.paddingLeft * 100}%`,
    top: `${g.paddingTop * 100}%`,
    right: `${g.paddingRight * 100}%`,
    bottom: `${g.paddingBottom * 100}%`,
  };
}

function gridInnerStyle(month: number) {
  const ml = getMonthLayout(month);
  if (!ml) return {};
  return {
    gridTemplateColumns: "repeat(7, 1fr)",
    gridTemplateRows: `repeat(${ml.rowCount}, 1fr)`,
  };
}
</script>

<style scoped>
.official-calendar-view {
  margin-top: 10px;
}
.official-calendar-view h3 {
  font-size: 16px;
  margin-bottom: 10px;
}
.calendars-scroll {
  max-height: 70vh;
  overflow-y: auto;
  margin-top: 8px;
}
.calendars-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.calendars-grid.calendars-grid-single {
  grid-template-columns: 1fr;
}
.official-month-card {
  display: flex;
  flex-direction: column;
  border-radius: 6px;
  overflow: hidden;
  min-width: 0;
}
.official-weekdays-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  flex-shrink: 0;
  gap: 0;
  background: rgba(255, 255, 255, 0.95);
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
}
.official-weekday {
  text-align: center;
  font-weight: bold;
  font-size: 10px;
  color: #333;
  padding: 4px 0;
}
.official-month-background {
  flex: 0 0 auto;
  width: 100%;
  position: relative;
  background-repeat: no-repeat;
  background-color: #f5f5f5;
}
.official-grid-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  pointer-events: none;
}
.official-grid-overlay > * {
  pointer-events: auto;
}
.official-grid-inner {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  flex: 1;
  min-height: 0;
  width: 100%;
  height: 100%;
  gap: 0;
}
.official-day-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  font-size: 11px;
  position: relative;
  min-width: 0;
  overflow: hidden;
}
/* 背景画像に日付ありのため日付文字は非表示。格子は透明で授業ハイライトを重ねやすくする */
.official-day-date {
  visibility: hidden;
  font-weight: 500;
}
.official-day-marker {
  position: absolute;
  inset: 4px;
  border-radius: 3px;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 8px;
  line-height: 1;
  overflow: hidden;
  min-width: 0;
}
.official-day-marker.marker-class {
  background: rgba(0, 102, 204, 0.4);
  color: #fff;
}
.official-day-marker.marker-class .marker-icon,
.official-day-marker.marker-class .marker-class-number {
  color: inherit;
}
.official-day-marker.marker-class .marker-icon {
  flex-shrink: 0;
}
.official-day-marker.marker-class .marker-class-number {
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.official-day-marker.marker-holiday {
  background: rgba(204, 0, 0, 0.35);
}
.official-day-cell.holiday .official-day-date {
  color: #c62828;
}
.official-day-cell.highlighted .official-day-date {
  font-weight: bold;
}
.official-day-cell.day-clickable {
  cursor: pointer;
}

.official-day-cell.day-clickable:hover {
  background: rgba(0, 0, 0, 0.1);
  border-radius: 4px;
}
.official-month-placeholder {
  border: 1px dashed #ccc;
  border-radius: 6px;
  padding: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #666;
  font-size: 12px;
}
</style>
