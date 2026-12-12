import { createHash } from "node:crypto";
import { CORE_SCHEMA } from "js-yaml";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import vueDevTools from "vite-plugin-vue-devtools";
import { viteSingleFile } from "vite-plugin-singlefile";
import yaml from "@modyfi/vite-plugin-yaml";

function calendarImages() {
  const images: Record<string, string> = {};
  for (const file of readdirSync("src/data").sort().filter(n => /^calendar_layout_\d{4}(_preview)?\.json$/.test(n))) {
    const layout = JSON.parse(readFileSync("src/data/" + file, "utf8"));
    for (const name of Object.values<string>(layout.images)) {
      if (file.endsWith("_preview.json") && existsSync("src/data/" + file.replace("_preview", ""))) continue;
      if (!/^[\w.-]+\.png$/i.test(name)) throw new Error("Unsupported offline image: " + name);
      images[name] = "data:image/png;base64," + readFileSync("public/" + name).toString("base64");
    }
  }
  return images;
}

// Ignore line endings and bundler-specific output when checking the tracked offline copy.
function sourceStamp() {
  const hash = createHash("sha256");
  const files = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter(f => /\.(vue|ts|css|json|yaml)$/.test(f)).map(f => "src/" + f.replaceAll("\\", "/"));
  for (const file of [...files.sort(), "index.html", "vite.config.ts", "pnpm-lock.yaml"]) {
    hash.update(file).update(readFileSync(file, "utf8").replace(/\r\n/g, "\n"));
  }
  hash.update(JSON.stringify(calendarImages()));
  return hash.digest("hex");
}

export default defineConfig(({ command }) => {
  const isSingleFile = process.env.BUILD_SINGLE_FILE === "true";

  return {
    base: isSingleFile ? "./" : "/course-scheduler/",
    define: { __CALENDAR_IMAGES__: JSON.stringify(isSingleFile ? calendarImages() : {}) },
    plugins: [
      vue(),
      yaml({ schema: CORE_SCHEMA }),
      ...(isSingleFile ? [viteSingleFile(), {
        name: "offline-source",
        transformIndexHtml: () => [{ tag: "meta", attrs: { name: "scheduler-source", content: sourceStamp() } }],
      }] : command === "serve" ? [vueDevTools()] : []),
    ],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    ...(isSingleFile
      ? {
          publicDir: false, // シングルファイルビルド時はpublicフォルダをコピーしない
          build: {
            outDir: "dist-single",
            cssCodeSplit: false,
            rollupOptions: {
              output: {
                inlineDynamicImports: true,
              },
            },
          },
        }
      : {}),
  };
});
