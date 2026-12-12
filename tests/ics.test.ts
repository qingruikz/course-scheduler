import { expect, test } from "vitest";
import { buildScheduleIcsBlob, buildCalendarIcsBlob } from "../src/utils/export";
import { courseOptions } from "../src/utils/icsOptions";
import { parseDate } from "../src/utils/academicDate";
import { encodePayload, decodePayload } from "../src/utils/icsPayload";
import { generateSchedule } from "../src/utils/scheduleGenerator";
import { convertYamlToCalendarData } from "../src/utils/yamlConverter";
import calendar from "../src/data/calendar_2027_preview.yaml";

const year = convertYamlToCalendarData([calendar]).years["2027"]!;
const slots = [{dayOfWeek:1,period:1,deliveryType:"online"}, {dayOfWeek:1,period:2,deliveryType:"face-to-face"}] as const;

test("partial final week, exceptions and per-slot room", async () => {
  const rows = generateSchedule(year, "1学期", 7, [...slots]);
  const opts = courseOptions("数学", [...slots]);
  opts.slots[1]!.room = "2,3";
  const file = await buildScheduleIcsBlob(rows,opts,"1学期").text();
  expect(file).toContain("UNTIL=20270517T085000");
  expect(file).toContain("UNTIL=20270510T104000");
  expect(file).not.toContain("20270517T104000");
  expect(file.match(/EXDATE:20270503/g)).toHaveLength(2);
  expect(file).toContain("LOCATION:2\\,3");
});

test("old settings cannot move classes, explicit no reminder is preserved", async () => {
  const original = courseOptions("数学", [slots[0]]);
  original.reminder1Minutes = null;
  const tuesday = [{...slots[0], dayOfWeek:2 as const}];
  const opts = courseOptions("数学",tuesday,undefined,original);
  const rows = generateSchedule(year, "1学期", 7, tuesday);
  const file = await buildScheduleIcsBlob(rows,opts,"1学期").text();
  expect(file).toContain("DTSTART:20270420T085000");
  expect(file).not.toContain("VALARM");
});

test("intensive direct and shared dates, no extra events", async () => {
  const row = { date:parseDate("2027-08-04"), dateKey:"2027-08-04", dateStr:"2027年08月04日（水）",
    dayOfWeek:"水曜日",isHoliday:false,deliveryMode:"online" as const,period:1 as const };
  const options = courseOptions("夏",[],[row]);
  const file = await buildScheduleIcsBlob([row],options,"夏期集中授業期間").text();
  expect(file).toContain("DTSTART:20270804T085000");
  expect(file).toContain("DTEND:20270804T103000");
  expect(file).not.toMatch(/NaN|undefined/);
  const q = encodePayload({ type:"schedule",year:2027,semester:"夏期集中授業期間",classSlots:[slots[0]],
    courseDays:7,classesPerWeek:1,icsExportOptions:options,localSchedule:[row] });
  expect(decodePayload(q)).toMatchObject({icsExportOptions:options});
  expect(decodePayload(q)).not.toHaveProperty("localSchedule");
});

test("academic calendar UID survives filtering and holiday end is exclusive",async () => {
  const output = async (both:boolean) => (await buildCalendarIcsBlob(year.events!,{
    classesHeldFilter:"false", includeTypes:both?["vacation","national_holiday"]:["national_holiday"]
  },2027).text()).replace(/\r\n /g,"");
  const all = await output(true);
  const holidays = await output(false);
  const uid = (s:string) => s.split("BEGIN:VEVENT").find(x=>x.includes("憲法記念日"))!.match(/UID:.+/)![0];
  expect(uid(all)).toBe(uid(holidays));
  expect(all).toContain("DTEND;VALUE=DATE:20280106");
});

import { downloadIcsFromPayload } from "../src/utils/icsDownload";
test("legacy link and changed calendar cannot silently shift classes",()=>{
  const options=courseOptions("A",[slots[0]]);
  const legacy={type:"schedule",year:2027,semester:"1学期",courseDays:7,classesPerWeek:1,
    selectedDaysOfWeek:[1],icsExportOptions:options};
  const decode=(p:unknown)=>decodePayload(Buffer.from(JSON.stringify(p)).toString("base64url"));
  const decoded=decode(legacy);
  expect(decoded?.type).toBe("schedule");
  if (decoded?.type!=="schedule") throw new Error("legacy link");
  expect(()=>downloadIcsFromPayload({...decoded,snapshot:["2027-04-20/0"]},{years:{2027:year}})).toThrow(/変更/);
  expect(decode({...legacy,semester:"夏期集中授業期間"})).toBeNull();
  options.slots[0]!.dateStr="2027年08月04日（水）";
  expect(decode({...legacy,semester:"夏期集中授業期間"})).toMatchObject({icsExportOptions:{slots:[{dateStr:"2027-08-04"}]}});
  expect(decodePayload("bad")).toBeNull();
  expect(decode({type:"calendar",year:2027})).toBeNull();
});
