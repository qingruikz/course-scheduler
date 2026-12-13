<template>
  <main class="overview">
    <div class="toolbar">
      <h2>{{ store.selectedYear }}年度の時間割</h2>
      <button class="export" :disabled="!!view.issues.length" aria-describedby="issues" @click="download">全科目をダウンロード (.ics)</button>
    </div>

    <div class="subjects">
      <button v-for="s in view.subjects" :key="s.name" :style="color(s.name)" @click="emit('select',s.name)">
        <strong>{{ s.name }}</strong> {{ s.actual }}/{{ s.target }}回 {{ s.reason || '設定済み' }}
        <span v-if="s.excluded">配信 {{ s.excluded }}回を除外（出力 {{ s.actual-s.excluded }}回）</span>
      </button>
    </div>
    <div id="issues" role="status" class="issues" v-if="view.issues.length">
      <div v-for="issue in view.issues" :key="issue">{{ issue }}</div>
      <button v-for="c in view.conflicts" :key="c.date+c.period" @click="go(c.date)">
        {{ c.date }} {{ c.period }}限 · {{ c.group.map(x=>x.name+' 第'+x.item.classNumber+'回').join('、') }}
      </button>
    </div>
    <div class="toolbar">
      <button :disabled="dates[0]! <= start" @click="go(dates[0]!, -7)">前週</button>
      <strong aria-live="polite">{{ dates[0] }} ～ {{ dates[6] }}</strong>
      <button :disabled="dates[6]! >= end" @click="go(dates[0]!, 7)">翌週</button>
      <label class="jump-control">
        <span aria-hidden="true">日付を選択</span>
        <input type="date" aria-label="指定日を含む週" :min="start" :max="end" @change="jump" />
      </label>
    </div>
    <p v-if="view.days.size && !hasLessons(dates)" class="empty-week">
      この週に授業はありません。
      <button v-if="previousLesson" @click="go(previousLesson)">前の授業週</button>
      <button v-if="nextLesson" @click="go(nextLesson)">次の授業週</button>
    </p>
    <div class="scroll" tabindex="0" aria-label="週ごとの時間割">
      <table>
        <thead><tr><th>時限</th>
          <th v-for="(date,i) in dates" :key="date" scope="col">
            {{ date.slice(5).replace('-','/') }}（{{ '月火水木金土日'[i] }}）
            <small>{{ date < start || date > end ? '年度外' : (view.days.get(date)?.live ?? 0)+'限 ・ 配信'+(view.days.get(date)?.demand ?? 0)+'回' }}</small>
          </th>
        </tr></thead>
        <tbody><tr v-for="period in [1,2,3,4,5,6,7,0]" :key="period">
          <th scope="row">{{ period ? period+'限' : '配信' }}</th>
          <td v-for="date in dates" :key="date">
            <strong class="warning" v-if="view.conflicts.some(c=>c.date===date && c.period===period)">時間割の重複</strong>
            <button v-for="{name,item} in view.days.get(date)?.slots.get(period)" :key="name+'/'+item.classNumber"
              :style="color(name)" @click="emit('select',name)">
              <b>{{ name }}</b>
              <small><DeliveryIcon :mode="item.deliveryMode!" :size="13" /> 第{{ item.classNumber }}回 · {{ item.deliveryMode==='online' ? 'オンライン' : period ? '対面' : 'オンデマンド' }}</small>
            </button>
          </td>
        </tr></tbody>
      </table>
    </div>
  </main>
</template>
<script setup lang="ts">
import { computed } from "vue";
import DeliveryIcon from "./DeliveryIcon.vue";
import { useSettingsStore } from "../stores/settingsStore";
import { dateKey, parseDate } from "../utils/academicDate";
import { overview, batchCalendar } from "../utils/scheduleOverview";
import { triggerDownload } from "../utils/icsDownload";

const store = useSettingsStore();
const emit = defineEmits<{ select:[name:string] }>();
const week = defineModel<string>("week", { required:true });
const start = store.selectedYear + "-04-01";
const end = (store.selectedYear+1) + "-03-31";
const view = computed(()=>overview(store.selectedYear,store.active));
function go(key:string, offset=0) {
  const d = parseDate(key);
  d.setDate(d.getDate() - (d.getDay()+6)%7 + offset);
  week.value = dateKey(d);
}

function jump(event:Event) {
  const input = event.target as HTMLInputElement;
  if (input.value && input.validity.valid) go(input.value);
}
const dates = computed(()=>{
  const d = parseDate(week.value || start);
  if (!week.value) d.setDate(d.getDate() - (d.getDay()+6)%7);
  return Array.from({length:7}, () => {
    const key = dateKey(d);
    d.setDate(d.getDate()+1);
    return key;
  });
});
const lessonDates = computed(() => [...view.value.days.keys()].sort());
function hasLessons(days: string[]) {
  return days.some(day => view.value.days.has(day));
}
const previousLesson = computed(() => lessonDates.value.filter(day => day < dates.value[0]!).at(-1));
const nextLesson = computed(() => lessonDates.value.find(day => day > dates.value[6]!));

if (view.value.days.size && (!week.value || !hasLessons(dates.value))) {
  go(view.value.subjects.find(subject => subject.name === store.currentSubject)?.first ?? lessonDates.value[0]!);
}

function color(name:string) {
  const hue = Array.from(name).reduce((n,c)=>(n*31+c.codePointAt(0)!)%360,0)*137.508%360;
  return {backgroundColor:"hsl("+hue+" 64% 94%)", borderLeft:"4px solid hsl("+hue+" 54% 40%)"};
}
function download() {
  try {
    triggerDownload(batchCalendar(store.selectedYear,store.active),store.selectedYear+"年度-全科目.ics");
  } catch (e) { window.alert((e as Error).message); }
}
</script>
<style scoped>
.overview { overflow:auto; min-height:0; background:white; padding:16px; color:#18344d; border-radius:10px; font-size:14px; }
.toolbar,.subjects { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px; }
h2 { margin:0 auto 0 0; font-size:18px; }
button,input { cursor:pointer; border:1px solid #bdd0dd; border-radius:6px; background:white; padding:8px; color:inherit; overflow-wrap:anywhere; text-align:left; }
button:hover:not(:disabled) { outline:2px solid #387da8; }
.export { background:#1463a2; color:white; }
button:disabled { opacity:.55; cursor:default; }
.issues,.warning { color:#922914; }
.issues { background:#fff2e9; padding:12px; margin-bottom:12px; border-radius:6px; overflow-wrap:anywhere; }
.issues button { margin:6px 6px 0 0; }
.scroll { overflow:auto; max-height:67vh; }
table { width:100%; min-width:940px; table-layout:fixed; border-spacing:0; }
th,td { padding:5px; border-right:1px solid #dae4eb; border-bottom:1px solid #dae4eb; height:36px; }
td { vertical-align:top; }
th { background:#edf4fa; }
thead th { position:sticky; top:0; z-index:2; }
th:first-child { width:48px; position:sticky; left:0; z-index:1; }
thead th:first-child { z-index:3; }
.jump-control { position:relative; display:inline-flex; align-items:center; padding:8px 12px; border:1px solid #bdd0dd; background:#f0f7fc; border-radius:6px; cursor:pointer; }
.jump-control input { position:absolute; inset:0; width:100%; opacity:0; padding:0; }
.jump-control input::-webkit-calendar-picker-indicator { position:absolute; inset:0; width:auto; height:auto; padding:0; cursor:pointer; }
.jump-control:focus-within { outline:2px solid #1463a2; }
.empty-week { color:#526579; }
.empty-week button { margin-left:6px; }
small,.subjects span { display:block; margin-top:4px; font-weight:400; }
td button { width:100%; margin:2px 0; }
@media(max-width:1024px) { .overview { flex:1 0 auto; padding:10px; } }
</style>
