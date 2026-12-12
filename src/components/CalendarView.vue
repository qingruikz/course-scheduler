<template>
  <div class="calendar-view">
    <h3>カレンダー表示</h3>
    <div class="calendars-scroll">
      <div
        class="calendars-grid"
        :class="{ 'calendars-grid-single': !twoColumns }"
      >
        <div
          v-for="month in reorderedMonths"
          :key="month.key"
          class="calendar-month"
        >
          <div class="calendar-header">
            {{ month.year }}年{{ month.month }}月
          </div>
          <div class="calendar-weekdays">
            <div v-for="day in weekdays" :key="day" class="weekday">
              {{ day }}
            </div>
          </div>
          <div class="calendar-days">
            <div
              v-for="(day, index) in month.days"
              :key="index"
              :class="[
                'calendar-day',
                {
                  highlighted: showMarkers && day.isHighlighted,
                },
                { holiday: showMarkers && day.isHoliday },
                { 'day-clickable': enableDayClick && day.day > 0 },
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
              <div v-if="day.day > 0" class="day-content">
                <span class="day-number">{{ day.day }}</span>
                <div v-if="showMarkers && day.dayDisplayInfo" class="day-info">
                  <div
                    v-if="day.dayDisplayInfo.isHoliday"
                    class="day-holiday-text"
                  >
                    休講
                  </div>
                  <div v-else class="day-class-info">
                    <DeliveryIcon
                      v-for="mode in day.dayDisplayInfo.modes" :key="mode" :mode="mode"
                      :size="10"
                      class="day-delivery-icon"
                    />
                    <span class="day-class-number">{{
                      day.dayDisplayInfo.classNumberDisplay
                    }}</span>
                  </div>
                </div>
              </div>
              <span v-else class="day-number empty"></span>
              <div v-if="showMarkers && day.dayDisplayInfo" class="popover">
                <div class="popover-content">
                  <div class="popover-date">
                    {{ day.dayDisplayInfo.dateStr ?? "" }}
                  </div>
                  <div
                    v-if="day.dayDisplayInfo.isHoliday"
                    class="popover-holiday"
                  >
                    （休講）{{ day.dayDisplayInfo.reason ?? "" }}
                  </div>
                  <div v-else class="popover-class">
                    <div class="popover-delivery">{{ day.dayDisplayInfo.delivery }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ScheduleItem } from "../types";
import DeliveryIcon from "./DeliveryIcon.vue";
import { getDayDisplayInfo, calendarIndex, monthRange, orderMonths } from "../utils/scheduleDisplay";
import { formatDateShort } from "../utils/scheduleGenerator";

const props = withDefaults(
  defineProps<{
    schedule: ScheduleItem[];
    twoColumns?: boolean;
    showMarkers?: boolean;
    /** スケジュールが空のとき表示する期間（集中授業モードでカレンダーを表示する用） */
    emptyDisplayRange?: { start: string; end: string } | null;
    /** 対象学期のみ表示（false で当年度全体を表示） */
    limitToSemester?: boolean;
    /** 表示年度（学年）。limitToSemester が false のときに使用 */
    year?: number;
    /** 集中授業モードで日付クリックを有効にする */
    enableDayClick?: boolean;
  }>(),
  {
    twoColumns: true,
    showMarkers: true,
    emptyDisplayRange: null,
    limitToSemester: true,
    year: 0,
    enableDayClick: false,
  },
);

const emit = defineEmits<{
  (e: "day-click", date: Date): void;
}>();

// 曜日のラベル（日曜日から土曜日）
const weekdays = ["日", "月", "火", "水", "木", "金", "土"];

function dayClickDate(
  month: { year: number; month: number },
  day: { day: number },
): Date {
  return new Date(month.year, month.month - 1, day.day);
}

const displayedMonths = computed(() => {
  const range = monthRange(props.year, props.limitToSemester, props.schedule, props.emptyDisplayRange);
  if (!range) return [];
  const { minDate, endYear, endMonth } = range;
  const cell = calendarIndex(props.schedule);
  // 生成する月データを格納する配列
  const months: Array<{
    key: string;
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
  }> = [];

  // 処理開始年月を設定（最小日付の年月）
  let currentYear = minDate.getFullYear();
  let currentMonth = minDate.getMonth();

  // 最小日付から最大日付+1ヶ月までのすべての月をループ処理
  while (
    currentYear < endYear ||
    (currentYear === endYear && currentMonth <= endMonth)
  ) {
    const year = currentYear;
    const month = currentMonth;
    // 月の最初の日（1日）を取得
    const firstDay = new Date(year, month, 1);
    // 月の最後の日を取得（次の月の0日 = 今月の最終日）
    const lastDay = new Date(year, month + 1, 0);
    // 月の最初の日の曜日を取得（0=日曜日、1=月曜日、...、6=土曜日）
    const firstDayOfWeek = firstDay.getDay();

    // この月の日付データを格納する配列
    const days: Array<{
      day: number;
      isHighlighted: boolean;
      isHoliday: boolean;
      holidayReason?: string;
      scheduleInfo?: ScheduleItem[];
      dayDisplayInfo?: ReturnType<typeof getDayDisplayInfo>;
    }> = [];

    // カレンダーグリッドの最初の週の空白セルを追加
    // 例: 月の1日が水曜日（3）の場合、日曜日（0）、月曜日（1）、火曜日（2）の3つの空白セルを追加
    for (let i = 0; i < firstDayOfWeek; i++) {
      days.push({
        day: 0, // 0は空白セルを表す
        isHighlighted: false,
        isHoliday: false,
      });
    }

    // 月のすべての日付（1日から最終日まで）を生成
    for (let day = 1; day <= lastDay.getDate(); day++) {
      const date = new Date(year, month, day);
      const dateStr = formatDateShort(date);
      days.push(cell(day, dateStr));
    }

    // 生成した月データを配列に追加
    months.push({
      key: `${year}-${month}`, // 一意のキー（例: "2025-3"）
      year,
      month: month + 1, // 月は0始まりなので+1（表示用）
      days,
    });

    // 次の月へ進む
    if (currentMonth === 11) {
      // 12月（11）の場合は、翌年の1月（0）に進む
      currentMonth = 0;
      currentYear++;
    } else {
      // それ以外の場合は、次の月に進む
      currentMonth++;
    }
  }

  return months;
});

/** グリッド表示用：上→下、左→右の順（列優先）に並べ替え */
const reorderedMonths = computed(() => orderMonths(displayedMonths.value, props.twoColumns));
</script>

<style scoped>
.calendar-view {
  margin-top: 10px;
}

.calendar-view h3 {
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

.calendar-month {
  border: 1px solid #ddd;
  border-radius: 6px;
  padding: 8px 6px;
  background: white;
}

.calendar-header {
  font-weight: bold;
  font-size: 12px;
  margin-bottom: 6px;
  text-align: center;
}

.calendar-weekdays {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 1px;
  margin-bottom: 3px;
}

.weekday {
  text-align: center;
  font-weight: bold;
  font-size: 9px;
  color: #666;
  padding: 2px;
}

.calendar-days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}

.calendar-day {
  aspect-ratio: 1;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  font-size: 12px;
  cursor: default;
  min-height: 0;
  padding: 6px 0;
  width: 20px;
  height: auto;
  min-height: 50px;
}

.calendar-day.day-clickable {
  cursor: pointer;
  margin: 0 auto;
  box-sizing: border-box;
  min-width: 0;
  overflow: hidden;
}

.calendar-day.day-clickable:hover {
  background: rgba(0, 0, 0, 0.1);
  border-radius: 4px;
}

.day-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
}

.day-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 15px;
  min-height: 15px;
  height: 15px;
  padding: 2px 4px;
  border-radius: 3px;
  transition: all 0.2s;
  line-height: 1;
}

.day-number.empty {
  visibility: hidden;
}

.calendar-day.highlighted .day-number {
  background-color: #0066cc;
  color: white;
  font-weight: bold;
}

.calendar-day.holiday .day-number {
  background-color: #ffcccc;
  color: #cc0000;
}

.calendar-day.highlighted.holiday .day-number {
  background-color: #ff6666;
  color: white;
}

.calendar-day {
  position: relative;
}

.day-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  font-size: 8px;
  line-height: 1;
  gap: 1px;
  min-width: 0;
  overflow: hidden;
}

.day-class-info {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: #0066cc;
  min-width: 0;
  overflow: hidden;
}

.day-class-info .day-delivery-icon,
.day-class-info .day-class-number {
  color: inherit;
}

.day-delivery-icon {
  flex-shrink: 0;
}

.day-class-number {
  font-size: 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

/* 休講：汉字 休講，红色（与现有一致） */
.day-holiday-text {
  font-size: 8px;
  color: #cc0000;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.popover {
  position: absolute;
  bottom: 100%;
  left: 50%;
  transform: translateX(-50%);
  margin-bottom: 5px;
  padding: 0;
  background-color: #333;
  color: white;
  border-radius: 4px;
  font-size: 11px;
  white-space: normal;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s;
  z-index: 1000;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  min-width: 150px;
}

.popover-content {
  padding: 8px 12px;
}

.popover-date {
  font-weight: bold;
  margin-bottom: 4px;
}

.popover-holiday {
  color: #ffcccc;
}

.popover-class {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.popover-delivery {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 3px;
  display: inline-block;
  background-color: rgba(255, 255, 255, 0.2);
}

.popover::after {
  content: "";
  position: absolute;
  top: 100%;
  left: 50%;
  transform: translateX(-50%);
  border: 5px solid transparent;
  border-top-color: #333;
}

.calendar-day:hover .popover {
  opacity: 1;
}
</style>
