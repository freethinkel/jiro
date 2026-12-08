// The app's icons, drawn from the favicon (src/lib/assets/favicon.svg): bun run brand-assets, after changing it.
// - icon-192/512: the rounded tile on transparency, as browsers show an installed app's icon
// - icon-maskable-512, apple-touch-icon: the tile to the edges; Android and iOS cut their own shape out of it, and the
//   mark sits inside the middle 80% that every shape keeps
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const mark = await readFile('src/lib/assets/favicon.svg', 'utf8');
const square = mark.replace(/ rx="[^"]*"/, '');
await writeFile('static/icons/icon.svg', square);

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, art] of [
	['icon-192.png', 192, mark],
	['icon-512.png', 512, mark],
	['icon-maskable-512.png', 512, square],
	['apple-touch-icon.png', 180, square]
] as const) {
	await page.setViewportSize({ width: size, height: size });
	await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${art}`);
	await page.screenshot({ path: `static/icons/${name}`, omitBackground: true });
}
await browser.close();
