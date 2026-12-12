import { expect, test } from "@playwright/test";

test("interrupted file, cancellation, v1 and independent same-name removal", async ({page})=>{
  // Trigger a real reader abort only for the deliberately interrupted file.
  await page.addInitScript(()=>{
    const read=FileReader.prototype.readAsText;
    FileReader.prototype.readAsText=function(blob,encoding){
      read.call(this,blob,encoding);
      if(blob instanceof File && blob.name==="abort.json") this.abort();
    };
  });
  await page.goto("./");
  const subject=page.locator("#subject");
  await subject.fill("数学");
  await page.locator(".generate-button").click();
  const legacy={version:1,subjectList:["数学"],currentSubject:"数学",
    subjectSettings:{"数学":{semester:"1学期",selectedDaysOfWeek:[2]}}};
  const upload=(name:string,data:unknown)=>page.locator(".hidden-file-input").setInputFiles({
    name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(data))});
  for (const file of ["abort.json","cancel.json","old.json"]) {
    const dialog=page.waitForEvent("dialog");
    const pending=upload(file,legacy);
    const confirm=await dialog;
    if (file==="abort.json") {
      expect(confirm.message()).toContain("読み込めません");
      await confirm.accept();
    } else {
      expect(confirm.message()).toContain("2027年度");
      expect(confirm.message()).toContain("数学");
      if(file==="cancel.json") await confirm.dismiss();
      else await confirm.accept();
    }
    await pending;
    if(file!=="old.json") await expect(page.locator(".schedule-date").first()).toContainText("04月19日");
  }
  await expect(page.locator(".schedule-date")).toHaveCount(0);
  await page.locator(".generate-button").click();
  await expect(page.locator(".schedule-date").first()).toContainText("04月20日");
  await page.selectOption("#year","2026");
  await subject.fill("数学");
  await page.locator(".generate-button").click();
  await page.selectOption("#year","2027");
  for (const action of ["cancel","confirm"]) {
    await subject.click();
    await page.locator(".subject-dropdown-delete").click();
    await page.locator(".confirm-modal-content .btn-"+action).click();
    await expect(subject).toHaveValue(action==="cancel"?"数学":"");
  }
  await page.selectOption("#year","2026");
  await expect(subject).toHaveValue("数学");
  await expect(page.locator(".schedule-date")).toHaveCount(7);
});

test("unavailable and invalid links are safe; calendar can still be generated",async({page})=>{
  const unknown=Buffer.from(JSON.stringify({type:"calendar",year:2025,
    calendarIcsOptions:{includeTypes:["vacation"],classesHeldFilter:"both"}})).toString("base64url");
  for(const q of ["bad",unknown]){
    await page.goto("./?action=calendar_modal&target=apple&q="+q);
    await expect(page.getByText(/リンクが無効/)).toBeVisible();
    await expect(page.locator(".modal-overlay")).toHaveCount(0);
    await page.locator(".generate-button").click();
    await expect(page.locator(".schedule-date")).toHaveCount(7);
  }
});
