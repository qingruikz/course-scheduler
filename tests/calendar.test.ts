import { expect, test } from "vitest";
import { convertYamlToCalendarData } from "../src/utils/yamlConverter";
import { generateSchedule, formatDateShort } from "../src/utils/scheduleGenerator";

const files = import.meta.glob("../src/data/calendar_*.yaml", { eager: true, import: "default" });
const data = convertYamlToCalendarData(Object.values(files) as any[]);
const year = data.years["2027"]!;

test("both annual files supply all terms and their own metadata", () => {
  expect(Object.keys(data.years)).toEqual(["2026", "2027"]);
  for (const y of Object.values(data.years)) {
    expect(Object.keys(y.semesters)).toHaveLength(8);
    expect(y.semesters["春季集中授業期間"]).toEqual(y.year === 2027
      ? ["2028-01-28", "2028-02-03"] : ["2027-01-29", "2027-02-03"]);
  }
  expect(year.updatedAt).toBe("2026-11-29");
  expect(data.years["2026"]!.updatedAt).toBe("2026-03-20");
});

test("winter break and substitute days are date-only", () => {
  const result = generateSchedule(year, "4学期", 7, [
    { dayOfWeek: 2, deliveryType: "online", period: 1 },
  ]);
  expect(result.filter(x => !x.isHoliday).map(x => formatDateShort(x.date))).toEqual([
    "2027-11-16", "2027-11-30", "2027-12-07", "2027-12-14",
    "2027-12-21", "2028-01-18", "2028-01-25",
  ]);
  const days = year.vacations.flatMap(v => v.dates);
  expect(days).toEqual(expect.arrayContaining(["2027-05-01", "2027-12-22", "2028-01-05", "2028-01-06", "2028-01-11"]));
  expect(days).not.toContain("2027-04-29");
  expect(days).not.toContain("2027-07-19");
});

test("two slots each keep their own identity even when the last week is partial", () => {
  const result = generateSchedule(year, "1学期", 7, [
    { dayOfWeek: 1, deliveryType: "online", period: 1 },
    { dayOfWeek: 1, deliveryType: "face-to-face", period: 2 },
  ]);
  expect(result.filter(x => x.isHoliday)).toHaveLength(1);
  expect(result.filter(x => !x.isHoliday).map(x => x.period)).toEqual([1,2,1,2,1,2,1]);
  expect(result.at(-1)).toMatchObject({ dateKey: "2027-05-17", slotIndex: 0 });
});

import { dateRange, parseDate } from "../src/utils/academicDate";
test("calendar date validation and isolated year errors",()=>{
  expect(()=>parseDate("2027-02-30")).toThrow();
  expect(dateRange("2028-02-28","2028-03-01")).toContain("2028-02-29");
  expect(()=>dateRange("2027-04-02","2027-04-01")).toThrow();
  const bad=structuredClone(Object.values(files).find((f:any)=>f.year===2027)) as any;
  delete bad.semesters["1学期"];
  const messages:string[]=[];
  const part=convertYamlToCalendarData([Object.values(files).find((f:any)=>f.year===2026),bad],m=>messages.push(m));
  expect(messages[0]).toContain("1学期");
  expect(Object.keys(part.years)).toEqual(["2026"]);
});
test("14 slots and mixed delivery",()=>{
  for(const weekday of [1,3] as const) {
    const result=generateSchedule(year,"前期",14,[{dayOfWeek:1,deliveryType:"online",period:2},
      {dayOfWeek:weekday, deliveryType:"on-demand"}]).filter(i=>!i.isHoliday);
    expect(result).toHaveLength(14);
    expect(result.filter(i=>i.deliveryMode==="on-demand").every(i=>!i.period)).toBe(true);
  }
});
