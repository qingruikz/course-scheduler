import { expect, test, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useSettingsStore } from "../src/stores/settingsStore";
import { overview, batchCalendar } from "../src/utils/scheduleOverview";
import { courseOptions } from "../src/utils/icsOptions";
import { generateSchedule } from "../src/utils/scheduleGenerator";
import { convertYamlToCalendarData } from "../src/utils/yamlConverter";
import calendar from "../src/data/calendar_2027_preview.yaml";
import type { ClassSlot, SemesterOption } from "../src/types";
const year = convertYamlToCalendarData([calendar]).years["2027"]!;
beforeEach(() => { setActivePinia(createPinia()); });
function add(name:string, periods: ClassSlot["period"][],semester:SemesterOption="1学期") {
  const s = useSettingsStore();
  s.addSubject(name);
  s.registerCurrentSubject();
  const classSlots:ClassSlot[] = periods.map(period=>({dayOfWeek:1,period,deliveryType:period?"online":"on-demand"}));
  s.patchCurrentSubjectSettings({semester,classSlots,classesPerWeek:periods.length as 1|2});
  s.saveSchedule(generateSchedule(year,semester,7,classSlots));
}
test("whole year, collisions, corrections and final recheck", async () => {
  const s=useSettingsStore();
  s.selectYear(2026); s.addSubject("未生成"); s.registerCurrentSubject(); s.selectYear(2027);
  const download=()=>batchCalendar(2027,s.active);
  expect(download).toThrow();
  add("A",[1,2]); add("B",[2]);
  const view = overview(2027,s.active);
  expect(view.conflicts.map(c=>c.date)).toEqual(["2027-04-19","2027-04-26","2027-05-10"]);
  expect(view.days.has("2027-05-03")).toBe(false);
  expect(view.days.get("2027-05-17")?.live).toBe(2);
  expect(download).toThrow();
  add("C",[2]);
  expect(overview(2027,s.active).conflicts[0]?.group).toHaveLength(3);
  s.removeSubject("C");
  add("B",[3]);
  expect((await download().text()).match(/BEGIN:VEVENT/g)).toHaveLength(3);
  add("C",[3],"2学期");
  expect(overview(2027,s.active).issues).toEqual([]);
  s.patchCurrentSubjectSettings({courseDays:14});
  expect(download).toThrow();
  s.failSchedule("不足");
  expect(download).toThrow(/不足/);
  s.patchCurrentSubjectSettings({courseDays:7});
  expect(download).not.toThrow();
});
test("separate delivery counts and exclusions, incomplete or excess manual", async () => {
  const s=useSettingsStore(); s.selectYear(2027);
  add("配信",[undefined]);
  const opt = courseOptions("配信",s.currentSubjectSettings.classSlots);
  opt.slots[0]!.addToCalendar=false;
  s.patchCurrentSubjectSettings({icsExportOptions:opt});
  expect(()=>batchCalendar(2027,s.active)).toThrow(/配信/);
  add("A",[1,2]);
  expect(overview(2027,s.active).days.get("2027-04-19")).toMatchObject({live:2,demand:1});
  expect(await batchCalendar(2027,s.active).text()).not.toContain("SUMMARY:配信");
  const rows=s.result!.rows.filter(i=>!i.isHoliday);
  s.patchCurrentSubjectSettings({semester:"夏期集中授業期間"});
  for(const partial of [rows.slice(0,5),[...rows,rows[0]!]]) {
    s.saveSchedule(partial);
    expect(()=>batchCalendar(2027,s.active)).toThrow(/回数/);
  }
});

test("two manual courses collide, move, lose a date and refill",async()=>{
  const s=useSettingsStore(); s.selectYear(2027);
  const dates=["04","05","06","07","08","09","10"].map(x=>"2027-08-"+x);
  function manual(name:string,p:1|2,n=7){
    s.addSubject(name);
    s.registerCurrentSubject();
    s.patchCurrentSubjectSettings({semester:"夏期集中授業期間"});
    s.saveSchedule(dates.slice(0,n).map((key,i)=>({
      dateKey:key,date:new Date(key+"T00:00:00"),dateStr:key,dayOfWeek:"",period:p,
      deliveryMode:"face-to-face",classNumber:i+1,isHoliday:false
    })));
  }
  manual("夏A",1); manual("夏B",1);
  expect(overview(2027,s.active).conflicts).toHaveLength(7);
  manual("夏B",2,6);
  expect(overview(2027,s.active).conflicts).toHaveLength(0);
  expect(()=>batchCalendar(2027,s.active)).toThrow(/不足/);
  manual("夏B",2);
  const file=await batchCalendar(2027,s.active).text();
  expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(14);
  expect(file).not.toContain("RRULE");
  const uids=(text:string)=>text.replace(/\r\n /g,"").match(/^UID:.+/gm)?.sort();
  s.active.registeredSubjects.reverse();
  expect(uids(await batchCalendar(2027,s.active).text())).toEqual(uids(file));
  s.selectYear(2026);
  s.addSubject("夏A");
  s.registerCurrentSubject();
  expect(overview(2026,s.active).issues).toEqual(["夏A 未生成"]);
  s.selectYear(2027);
  expect(overview(2027,s.active).issues).toEqual([]);
});
