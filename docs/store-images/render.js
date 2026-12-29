// Renders the source.svg files to the PNG sizes the App Store asks for. Needs Playwright with Chromium.
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "../..");
const IMAGES = {
	"assets/images": {
		small: [250, 175],
		large: [500, 350],
		xlarge: [1000, 700],
	},
	"drivers/ems-device/assets/images": {
		small: [75, 75],
		large: [500, 500],
		xlarge: [1000, 1000],
	},
};

(async () => {
	const browser = await chromium.launch();
	const page = await browser.newPage();
	for (const [folder, sizes] of Object.entries(IMAGES)) {
		const svg = readFileSync(path.join(ROOT, folder, "source.svg"), "utf8");
		for (const [name, [width, height]] of Object.entries(sizes)) {
			await page.setViewportSize({ width, height });
			await page.setContent(
				`<style>body{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`,
			);
			await page.screenshot({ path: path.join(ROOT, folder, `${name}.png`) });
		}
	}
	await browser.close();
})();
