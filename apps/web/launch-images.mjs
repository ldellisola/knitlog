// Draws the iPhone launch images in public/. Run again after changing the icon or the list in vite.config.ts.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const at = (path) => new URL(path, import.meta.url);
const icon = readFileSync(at("public/icon.svg"), "utf8");
const list = /const iphones = (\[[\s\S]*?\]) as const/.exec(readFileSync(at("vite.config.ts"), "utf8"))[1];
const iphones = JSON.parse(list.replace(/,\s*\]$/, "]"));

const browser = await chromium.launch();
for (const [width, height, deviceScaleFactor] of iphones) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#1f2a44}svg{width:128px;height:128px}</style>${icon}`);
  writeFileSync(at(`public/icon-launch-${width * deviceScaleFactor}x${height * deviceScaleFactor}.png`), await page.screenshot());
  await page.close();
}
await browser.close();
