import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";

function stamp(path) {
  const html = readFileSync(path, "utf8");
  const value = html.match(/name="scheduler-source" content="([a-f0-9]{64})"/)?.[1];
  assert.ok(value, "Missing source stamp: " + path);
  assert.ok(!/<script[^>]+src=/.test(html.slice(0,html.indexOf("<script")+200)));
  for (const name of ["calendar_2026.png","calendar_2027_preview.png"]) {
    assert.ok(html.includes(readFileSync("public/"+name).toString("base64")), "Missing "+name);
  }
  return value;
}
assert.equal(stamp("dist-single/index.html"), stamp(process.argv[2]), "Run pnpm build:single and update dist-single/index.html");
console.log("Offline source stamp and embedded images verified.");
