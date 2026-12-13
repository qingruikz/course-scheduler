import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFileSync, copyFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { read, utils } from "xlsx";

async function download(page: Page, button: Locator) {
  const [file] = await Promise.all([page.waitForEvent("download", {timeout:15000}), button.click()]);
  return readFileSync(await file.path());
}
function unfold(bytes:Buffer) {
  return bytes.toString().replace(/\r?\n[ \t]/g,"");
}
function expand(file:string) {
  expect(file.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  expect(file.match(/END:VCALENDAR/g)).toHaveLength(1);
  const events=file.split("BEGIN:VEVENT").slice(1);
  const ids = new Set<string>();
  const times:string[]=[];
  for (const e of events) {
    expect(e).toContain("END:VEVENT");
    ids.add(e.match(/UID:(.+)/)![1]!);
    const start=e.match(/DTSTART:(\d{8}T\d{6})/)![1]!;
    const end=e.match(/UNTIL=(\d{8}T\d{6})/)?.[1] ?? start;
    const date=new Date(start.replace(/^(\d{4})(\d\d)(\d\d).+$/,"$1-$2-$3T00:00:00Z"));
    for (;;) {
      const key = date.toISOString().slice(0,10).replaceAll("-","")+start.slice(8);
      if (key>end) break;
      if (!e.includes("EXDATE:"+key)) times.push(key);
      date.setUTCDate(date.getUTCDate()+7);
    }
  }
  expect(ids.size).toBe(events.length);
  return times.sort();
}
async function name(page:Page,value:string) {
  await page.locator("#subject").fill(value);
  await page.locator("#subject").press("Tab");
}
async function generate(page:Page) { await page.locator(".generate-button").click(); }
async function register(page:Page) {
  await page.getByRole("button", {name:"時間割に登録", exact:true}).click();
}
async function all(page:Page) { await page.getByRole("tab",{name:"時間割",exact:true}).press("Enter"); }
async function direct(page:Page, offline=false) {
  await page.locator(".ics-button").click();
  await page.locator(".btn-next").click();
  if(!offline) await page.locator(".calendar-option-card").last().click();
  await page.locator(".btn-next").click();
  const file=unfold(await download(page,page.locator(".btn-download")));
  await page.locator(".close-button").click();
  return file;
}
async function collision(page:Page,offline=false) {
  await name(page,"数学");
  await page.getByText("週2回",{exact:true}).click();
  await page.locator(".slot-day-select").last().selectOption("1");
  await page.locator(".slot-period-select").last().selectOption("2");
  await generate(page);
  await register(page);
  const a=expand(await direct(page,offline));
  expect(a).toEqual(["20270419","20270426","20270510"].flatMap(d=>[d+"T085000",d+"T104000"]).concat("20270517T085000"));
  await name(page,"英語");
  await page.getByText("週1回",{exact:true}).click();
  await page.locator(".slot-period-select").first().selectOption("2");
  await generate(page);
  await register(page);
  await all(page);
  const issues=page.locator("#issues");
  await expect(issues.locator("button")).toHaveCount(3);
  for(const d of ["04-19","04-26","05-10"]) await expect(issues).toContainText(d);
  await page.getByLabel("指定日を含む週").fill("2027-05-17");
  await expect(page.locator(".export")).toBeDisabled();
  await page.locator(".subjects button").last().click();
  await page.locator(".slot-period-select").first().selectOption("3");
  await expect(page.locator(".schedule-date")).toHaveCount(0);
  await generate(page);
  await all(page);
  await expect(page.locator(".toolbar strong")).toContainText("2027-05-17");
  const batch=expand(unfold(await download(page,page.locator(".export"))));
  expect(batch).toHaveLength(14);
  await page.locator(".subjects button").last().click();
  expect(batch).toEqual(a.concat(expand(await direct(page,offline))).sort());
}
test("whole year check, 4+3, three conflicts and 14 merged",async({page})=>{
  await page.goto("./");
  await collision(page);
});
for (const zone of ["Asia/Tokyo","America/Los_Angeles"]) test("winter, spring, views "+zone,async({browser,baseURL})=>{
  const page=await browser.newPage({timezoneId:zone});
  await page.goto(baseURL!);
  await name(page,"冬");
  await page.selectOption("#semester","4学期");
  await page.selectOption(".slot-day-select","2");
  await generate(page);
  const expected=["20271116","20271130","20271207","20271214","20271221","20280118","20280125"];
  await expect(page.locator(".official-day-cell.highlighted")).toHaveCount(7);
  expect(expand(await direct(page)).map(x=>x.slice(0,8))).toEqual(expected);
  const switches=page.locator(".toggle-switch-slider");
  await switches.first().click();
  await expect(page.locator(".calendar-view .highlighted:not(.holiday)")).toHaveCount(7);
  await expect(page.locator(".calendar-view .holiday")).toHaveCount(4);
  for(const i of [1,2,3,2,0]) await switches.nth(i).click();
  for(const y of ["2027","2026"]) {
    await page.selectOption("#year",y);
    await expect(page.locator("#semester option")).toHaveCount(8);
    await page.selectOption("#semester","春季集中授業期間");
    await generate(page);
    const first=y==="2027"?"2028/1/28":"2027/1/29";
    await page.locator(".official-day-cell").filter({hasText:first}).first().click();
    await page.locator(".modal-overlay .btn-confirm").click();
    await expect(page.locator(".schedule-date")).toHaveCount(1);
    await page.locator(".official-day-cell").filter({hasText:first.slice(0,4)+"/2/4"}).first().click();
    await expect(page.locator(".modal-date")).toHaveCount(0);
  }
  await page.close();
});
test("isolated file offline",async({page,context},info)=>{
  const dir=info.outputPath("isolated");
  mkdirSync(dir,{recursive:true});
  copyFileSync(process.env.OFFLINE_HTML || "dist-single/index.html",dir+"/index.html");
  await context.setOffline(true);
  await page.goto(pathToFileURL(dir+"/index.html").href);
  for(const y of ["2026","2027"]) {
    await page.selectOption("#year",y);
    await expect(page.locator(".calendar-info").first()).toContainText(y==="2026"?"2026-03-20":"2026-11-29");
    await generate(page);
    await expect(page.locator(".official-month-background").first()).toHaveCSS("background-image",/data:image\/png/);
  }
  await collision(page,true);
  await page.selectOption("#semester","4学期");
  await page.selectOption(".slot-day-select","2");
  await generate(page);
  expect(expand(await direct(page,true)).slice(-2).map(x=>x.slice(0,8))).toEqual(["20280118","20280125"]);
});
test("import atomicity, independent years and list exports",async({page})=>{
  await page.goto("./");
  await name(page,"数学");
  await generate(page);
  await page.selectOption("#year","2026");
  await name(page,"旧年度");
  await page.locator(".settings-icon-button").click();
  const file=await download(page,page.getByText("設定をエクスポート（2026年度）",{exact:true}));
  await page.selectOption("#year","2027");
  const upload=(buffer:Buffer)=>page.locator(".hidden-file-input").setInputFiles({name:"test.json",mimeType:"application/json",buffer});
  const invalid=JSON.parse(file.toString());
  invalid.subjectSettings["旧年度"].icsExportOptions={subjectName:"B"};
  await upload(Buffer.from(JSON.stringify(invalid)));
  await expect(page.getByText(/設定が不正/).first()).toBeVisible();
  await expect(page.locator("#subject")).toHaveValue("数学");
  await expect(page.locator(".schedule-date").first()).toContainText("04月19日");
  page.once("dialog",d=>d.accept());
  await upload(file);
  await expect(page.locator("#year")).toHaveValue("2026");
  await generate(page);
  await expect(page.locator(".schedule-date").first()).toContainText("04月20日");
  await expect(page.locator(".official-month-background").first()).toHaveCSS("background-image",/calendar_2026.png/);
  await page.selectOption("#year","2027");
  await expect(page.locator("#subject")).toHaveValue("数学");
  for(const label of ["Excel","TXT","JSON","Markdown"]) {
    await page.locator(".export-button").click();
    const bytes=await download(page,page.getByText(label,{exact:true}));
    const text=label==="Excel"?utils.sheet_to_csv(read(bytes).Sheets["授業日程"]!):bytes.toString();
    expect(text).toContain("2027年04月19日");
    expect(text).toContain("2027年05月03日");
  }
});
test("intensive editable and protected",async({page})=>{
  await page.goto("./");
  await page.selectOption("#semester","夏期集中授業期間");
  await generate(page);
  await page.locator(".official-day-cell").filter({hasText:"2027/8/4"}).first().click();
  await page.locator(".btn-add-slot").click();
  await page.locator(".modal-overlay .btn-confirm").click();
  await name(page,"夏");
  await generate(page);
  await page.getByRole("button",{name:"キャンセル"}).click();
  const file=await direct(page);
  expect(expand(file)).toEqual(["20270804T085000","20270804T104000"]);
  expect(file).toContain("DTEND:20270804T103000");
  await page.locator(".btn-reset").click();
  await page.locator(".btn-confirm").click();
  await expect(page.locator(".schedule-date")).toHaveCount(0);
});
test("Mapper import, roundtrip and year validation",async({page})=>{
  await page.goto("./admin/calendar-mapper");
  const file="src/data/calendar_layout_2027_preview.json";
  await page.locator('input[type=file][accept*="json"]').setInputFiles(file);
  await expect(page.locator(".year-input")).toHaveValue("2027");
  await page.locator('input[type=file]').first().setInputFiles("public/calendar_2027_preview.png");
  const button=page.getByText("JSON をエクスポート",{exact:true});
  const layout=JSON.parse((await download(page,button)).toString());
  expect(layout.months).toEqual(JSON.parse(readFileSync(file,"utf8")).months);
  await page.fill(".year-input","2028");
  await expect(page.getByText(/年度変更後/)).toBeVisible();
  const dialog=page.waitForEvent("dialog");
  const pending=button.click();
  const message=await dialog;
  expect(message.message()).toMatch(/先頭日/);
  await message.accept();
  await pending;
  await page.locator('input[type=file]').first().setInputFiles({
    name:"calendar_2028.png",mimeType:"image/png",buffer:readFileSync("public/calendar_2027_preview.png")
  });
  await expect(page.locator(".path-input")).toHaveValue("calendar_2028.png");
  await page.fill(".path-input","");
  const noPath=page.waitForEvent("dialog");
  const blocked=button.click();
  const warning=await noPath;
  expect(warning.message()).toMatch(/画像/);
  await warning.accept();
  await blocked;
  await page.fill(".path-input","calendar_2028.png");
  for(const month of [5,11]) {
    const entry=page.getByRole("listitem").nth(month-1);
    await expect(entry).toHaveText(month+" 月");
    await entry.click();
    await page.locator('input[type=date]').fill(month===5?"2028-05-01":"2028-11-01");
  }
  page.once("dialog",d=>d.accept());
  const next=JSON.parse((await download(page,button)).toString());
  expect(next.year).toBe(2028);
  expect(next.months["1"].firstCellDate).toBe("2029-01-01");
  expect(next.months["4"].monthBox).toEqual(layout.months["4"].monthBox);
  await page.locator('input[accept*="json"]').setInputFiles({
    name:"calendar_layout_2028.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(next))
  });
  await expect(page.getByText(/年度変更後/)).toHaveCount(0);
});

test("preferences, changed weekday and new subject",async({page})=>{
  await page.goto("./");
  await name(page,"A");
  await generate(page);
  await page.locator(".ics-button").click();
  await page.locator(".reminder-select").selectOption({label:"なし"});
  await page.locator(".room-input").fill("Room A");
  await page.locator("#ics-custom-memo").fill("private");
  await page.locator(".period-select").selectOption({label:"カスタム"});
  await page.locator(".time-input").first().fill("13:30");
  await page.locator(".time-input").last().fill("12:00");
  await expect(page.locator(".btn-next")).toBeDisabled();
  await page.locator(".time-input").last().fill("14:30");
  await page.locator(".btn-next").click();
  await page.locator(".calendar-option-card").last().click();
  await page.locator(".btn-next").click();
  const file=unfold(await download(page,page.locator(".btn-download")));
  expect(file).not.toContain("VALARM");
  expect(file).toContain("DTSTART:20270419T133000");
  await page.locator(".close-button").click();
  await page.selectOption(".slot-day-select","2");
  await generate(page);
  const changed=await direct(page);
  expect(changed).not.toContain("VALARM");
  expect(changed).not.toContain("Room A");
  expect(expand(changed)).toHaveLength(7);
  expect(expand(changed)[0]).toBe("20270420T085000");
  await name(page,"B");
  await generate(page);
  const other=await direct(page);
  expect(other).toContain("SUMMARY:B");
  expect(other).not.toContain("private");
});
test("phone link from QR flow and academic calendar",async({page,context,baseURL})=>{
  await context.grantPermissions(["clipboard-read","clipboard-write"]);
  await page.goto("./");
  await name(page,"数学");
  await generate(page);
  const mobile=page.context();
  const phone=await mobile.browser()!.newPage({userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile/15E148 Safari/604.1"});
  const recipient = await mobile.newPage();
  await recipient.goto(baseURL!);
  await name(recipient,"受信者");
  for (const academic of [false,true]) {
    if(academic) {
      await page.locator(".admin-icon-button-header").click();
      await page.locator(".header .dropdown-item").first().click();
    } else await page.locator(".ics-button").click();
    await page.locator(".btn-next").click();
    await page.locator(".btn-next").click();
    await expect(page.locator(".qr-image").first()).toBeVisible();
    await page.locator(".btn-copy").first().click();
    await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toContain("calendar_modal");
    const url=await page.evaluate(()=>navigator.clipboard.readText());
    await phone.goto(url);
    const result=unfold(await download(phone,phone.locator(".btn-download")));
    if(academic) expect(result).toContain("DTSTART;VALUE=DATE:20271222");
    else expect(expand(result)).toHaveLength(7);
    await phone.locator(".close-button").click();
    await expect(recipient.locator("#subject")).toHaveValue("受信者");
    await expect(phone.locator("#subject")).toHaveValue("");
    await name(phone,"別科目");
    await generate(phone);
    await phone.locator(".ics-button").click();
    await expect(phone.locator("#ics-subject")).toHaveValue("別科目");
    await phone.locator(".close-button").click();
    await page.locator(".close-button").click();
  }
  await phone.close();
});
test("narrow layout, partial Sunday and on-demand",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("./");
  await all(page);
  await expect(page.locator(".export")).toBeDisabled();
  await page.getByRole("tab",{name:"スケジュール生成"}).click();
  await name(page,"非常に長い科目名・地域経済学入門演習と実践");
  await page.selectOption("#semester","夏期集中授業期間");
  await generate(page);
  await page.locator(".official-day-cell").filter({hasText:"2027/8/8"}).first().click();
  await page.locator(".btn-add-slot").click();
  await page.locator(".btn-add-slot").click();
  await page.locator(".modal-overlay .slot-delivery-trigger").last().click();
  await page.locator(".slot-delivery-option").last().click();
  await page.locator(".modal-overlay .btn-confirm").click();
  await register(page);
  await all(page);
  await expect(page.locator("thead th").last()).toContainText("2限 ・ 配信1回");
  await expect(page.locator("tbody tr").last().locator("button")).toHaveCount(1);
  await expect(page.locator(".export")).toBeDisabled();
  await expect(page.locator(".subjects")).toContainText("3/7");
  expect(await page.locator(".scroll").evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await page.locator(".subjects button").press("Enter");
  expect(expand(await direct(page))).toHaveLength(3);
});

test("empty delivery and manual edits must stop a batch",async({page})=>{
  await page.goto("./");
  await name(page,"配信");
  await page.locator(".slot-delivery-trigger").first().click();
  await page.locator(".slot-delivery-option").last().click();
  await generate(page);
  await page.locator(".ics-button").click();
  await page.locator(".slot-od-one-row .toggle-switch-slider").click();
  await page.locator(".btn-next").click();
  await register(page);
  await all(page);
  await expect(page.locator(".export")).toBeDisabled();
  await expect(page.locator(".subjects")).toContainText("出力 0回");
  await page.getByRole("tab",{name:"スケジュール生成"}).click();
  await name(page,"集中");
  await page.selectOption("#semester","夏期集中授業期間");
  await generate(page);
  await register(page);
  const cell=page.locator(".official-day-cell").filter({hasText:"2027/8/4"}).first();
  for(const n of [1,5,7]) {
    await cell.click();
    while(await page.locator(".modal-overlay .slot-row").count()<n) await page.locator(".btn-add-slot").click();
    await page.locator(".modal-overlay .btn-confirm").click();
    for(const btn of [".generate-button",".btn-reset"]) {
      await page.locator(btn).click();
      await page.locator(".confirm-modal-content .btn-cancel").click();
      await expect(page.locator(".schedule-date")).toHaveCount(n);
    }
    await all(page);
    if(n<7) await expect(page.locator(".export")).toBeDisabled();
    else expect(expand(unfold(await download(page,page.locator(".export"))))).toHaveLength(7);
    await page.locator(".subjects button").last().click();
  }
  await generate(page);
  await page.locator(".confirm-modal-content .btn-confirm").click();
  await expect(page.locator(".schedule-date")).toHaveCount(0);
});
test("slow old layout, repeated switches, failure recovery and clipboard",async({page,context})=>{
  await context.grantPermissions(["clipboard-read","clipboard-write"]);
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>release=resolve);
  await page.route(/calendar_layout_2026-.*js$/,async route=>{ await wait; await route.continue(); });
  await page.goto("./");
  await page.fill("#subject","試験");
  await generate(page);
  await page.selectOption("#year","2026");
  await page.selectOption("#year","2027");
  release();
  await expect(page.locator(".official-month-background").first()).toHaveCSS("background-image",/calendar_2027_preview.png/);
  await page.getByText("14回",{exact:true}).click();
  await generate(page);
  await register(page);
  await all(page);
  await expect(page.locator(".export")).toBeDisabled();
  await expect(page.locator(".subjects")).toContainText("不足");
  await page.locator(".subjects button").click();
  await page.getByText("7回",{exact:true}).click();
  await expect(page.locator(".schedule-date")).toHaveCount(7);
  await page.locator(".export-button").click();
  await page.getByText("クリップボードにコピー",{exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toContain("04月19日");
});

test("register a named late-term course and recover from an empty week", async ({page}) => {
  await page.goto("./");
  await name(page, "財政学2");
  await page.selectOption("#semester", "後期");
  await page.selectOption(".slot-day-select", "2");
  await page.getByText("14回", {exact:true}).click();
  await generate(page);
  await all(page);
  await expect(page.locator(".subjects button")).toHaveCount(0);
  await page.getByRole("tab", {name:"スケジュール生成"}).click();
  await register(page);
  await all(page);
  await expect(page.getByRole("tabpanel").getByRole("combobox")).toHaveCount(0);
  await expect(page.locator(".subjects")).toContainText("14/14");
  await expect(page.locator("tbody button").first()).toContainText("財政学2");
  await page.getByLabel("指定日を含む週").fill("2027-11-08");
  await expect(page.getByText("この週に授業はありません。")).toBeVisible();
  await page.getByRole("button", {name:"次の授業週"}).click();
  await expect(page.locator("tbody button").first()).toContainText("財政学2");
  await page.getByLabel("指定日を含む週").fill("2027-11-08");
  await page.getByRole("tab", {name:"スケジュール生成"}).click();
  await all(page);
  await expect(page.locator("tbody button").first()).toContainText("財政学2");
});

test("intensive share, Google and Outlook files, delete and long link fallback",async({page,context,browser})=>{
  await context.grantPermissions(["clipboard-read","clipboard-write"]);
  await page.goto("./");
  await name(page,"夏期演習");
  await page.selectOption("#semester","夏期集中授業期間");
  await generate(page);
  const day=page.locator(".official-day-cell").filter({hasText:"2027/8/4"}).first();
  await day.click();
  await page.locator(".btn-add-slot").click();
  await page.locator(".modal-overlay .btn-confirm").click();
  const expected=["20270804T085000","20270804T104000"];
  for(const target of [1,2,0]){
    await page.locator(".ics-button").click();
    await page.locator(".btn-next").click();
    await page.locator(".calendar-option-card").nth(target).click();
    await page.locator(".btn-next").click();
    if (target) {
      expect(expand(unfold(await download(page,page.locator(".btn-download").first())))).toEqual(expected);
    } else {
      await expect(page.locator(".qr-image")).toBeVisible();
      await page.locator(".btn-copy").click();
      await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toContain("target=apple");
      const phone=await browser.newPage({userAgent:"Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/16.0 Mobile Safari/604.1"});
      await phone.goto(await page.evaluate(()=>navigator.clipboard.readText()));
      expect(expand(unfold(await download(phone,phone.locator(".btn-download"))))).toEqual(expected);
      await phone.close();
    }
    await page.locator(".close-button").click();
  }
  await day.click();
  await page.locator(".btn-remove-slot").last().click();
  await page.locator(".modal-overlay .btn-confirm").click();
  expect(expand(await direct(page))).toEqual(expected.slice(0,1));
  await page.locator(".ics-button").click();
  await page.fill("#ics-custom-memo",Array.from({length:4000},(_,i)=>String.fromCharCode(0x4e00+i)).join(""));
  await page.locator(".btn-next").click();
  await page.locator(".btn-next").click();
  await expect(page.locator(".qr-error-msg")).toBeVisible();
  await page.locator(".btn-copy").click();
  await expect.poll(()=>page.evaluate(async()=>(await navigator.clipboard.readText()).length)).toBeGreaterThan(3000);
});
