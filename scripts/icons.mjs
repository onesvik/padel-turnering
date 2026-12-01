// Draws the app icons into public/: `pnpm icons`.
//
// Home screen icons show the name on two lines (PAD / EL + the logo ball as O) in the app's own
// display font, so they're drawn by a browser (Playwright's Chromium) rather than an SVG
// rasterizer that wouldn't have the font. The browser tab gets just the ball, since the name
// can't be read at 16 px. Keep the ball in step with src/ui/logo.tsx.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const root = new URL("..", import.meta.url);
const out = (name) => new URL(`public/${name}`, root);
const font = readFileSync(
  new URL("node_modules/@fontsource/big-shoulders-display/files/big-shoulders-display-latin-800-normal.woff2", root),
).toString("base64");

const court = "#1d5aa3";
const chalk = "#f7f9fb";
const ball = "#d7ff3d";
const seams = "M0.6 6.2C4.6 8.6 7.6 14.4 8.4 24.4M23.4 17.8C19.4 15.4 16.4 9.6 15.6 -0.4";

/** The logo ball as SVG markup: yellow, green seams with white on top, clipped to the rim. */
function ballSvg(cx, cy, r) {
  const k = r / 12;
  const p = (x, y) => `${(cx + (x - 12) * k).toFixed(1)} ${(cy + (y - 12) * k).toFixed(1)}`;
  const d = `M${p(0.6, 6.2)}C${p(4.6, 8.6)} ${p(7.6, 14.4)} ${p(8.4, 24.4)}M${p(23.4, 17.8)}C${p(19.4, 15.4)} ${p(16.4, 9.6)} ${p(15.6, -0.4)}`;
  return `<clipPath id="rim"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="${ball}"/>
  <g clip-path="url(#rim)" fill="none" stroke-linecap="round">
    <path d="${d}" stroke="#9cc21a" stroke-width="${(3.4 * k).toFixed(1)}"/>
    <path d="${d}" stroke="#ffffff" stroke-width="${(1.9 * k).toFixed(1)}"/>
  </g>`;
}

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="${court}"/>
  ${ballSvg(256, 256, 176)}
</svg>
`;

/** The two-line name, filling `scale` of the 512 px square (maskable icons need a margin). */
const nameIcon = (scale) => `<!doctype html>
<style>
  @font-face { font-family: Display; src: url(data:font/woff2;base64,${font}) format("woff2"); }
  html, body { margin: 0; }
  body { width: 512px; height: 512px; background: ${court}; display: grid; place-items: center; overflow: hidden; }
  .name { font: 800 210px/0.86 Display; text-transform: uppercase; display: flex; flex-direction: column; align-items: center; transform: scale(${scale}); }
  .pad { color: ${chalk}; }
  .elo { display: flex; align-items: baseline; color: ${ball}; margin-top: -4px; }
  .elo svg { width: 0.8em; height: 0.8em; margin-left: 0.03em; border-radius: 50%; background: ${ball}; }
</style>
<div class="name">
  <span class="pad">Pad</span>
  <span class="elo">El<svg viewBox="0 0 24 24"><path d="${seams}" fill="none" stroke="#9cc21a" stroke-width="3.4" stroke-linecap="round"/><path d="${seams}" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/></svg></span>
</div>`;

const icons = [
  ["pwa-64x64.png", 64, 1],
  ["pwa-192x192.png", 192, 1],
  ["pwa-512x512.png", 512, 1],
  ["apple-touch-icon-180x180.png", 180, 1],
  // Android may crop to a circle of 80 % of the width, so the name sits a little smaller.
  ["maskable-icon-512x512.png", 512, 0.82],
];

const browser = await chromium.launch();
async function render(html, size, transparent = false) {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: size / 512 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ omitBackground: transparent });
  await page.close();
  return png;
}

for (const [name, size, scale] of icons) writeFileSync(out(name), await render(nameIcon(scale), size));

writeFileSync(out("favicon.svg"), favicon);
const tabHtml = `<!doctype html><style>html,body{margin:0;background:transparent}</style>${favicon}`;
const ico = await Promise.all([16, 32, 48].map(async (size) => [size, await render(tabHtml.replace("<svg ", '<svg width="512" height="512" '), size, true)]));
writeFileSync(out("favicon.ico"), toIco(ico));
await browser.close();
console.log(`Wrote ${icons.length + 2} icons to public/`);

/** An .ico holding PNG images, which every current browser reads. */
function toIco(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(([size, png], i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(png.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(([, png]) => png)]);
}
