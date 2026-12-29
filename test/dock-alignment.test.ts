// Both rows align across widths, even when the window would otherwise fit raised tabs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { BROWSER_SKIP, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { context, withWorld } from "./world.ts";

const THEMES = fileURLToPath(new URL("../../pi-roam-themes", import.meta.url));
const THREADS = fileURLToPath(new URL("../../pi-roam-threads", import.meta.url));

async function aligns(plugins: readonly string[]): Promise<void> {
	await withWorld({ plugins }, async (world) => {
		const { browser, page } = world;
		await world.model(["Done."]);
		const pi = await world.pi();
		const project = await world.project("project", world.folder);
		const thread = await world.thread("Thread", project);
		await page.open(`/w/${pi}/${project}/${thread}`);
		const chat = '[data-pane-tabs]:has([data-pane-tab="transcript"])';
		const dock = "[data-side-dock-bar]";
		const aligned = async () => {
			await browser.settled(chat);
			await browser.settled(dock);
			const left = await browser.box(chat);
			const right = await browser.box(dock);
			assert.ok(Math.abs(left.y - right.y) < 1, `Tab tops: ${left.y} vs ${right.y}`);
			assert.ok(Math.abs(left.y + left.height - right.y - right.height) < 1, "Tab bottoms align");
		};
		await aligned();
		await browser.click('[aria-label="Hide side panels"]');
		await browser.wait('document.querySelector("[data-side-dock=closed]")');
		assert.equal(await browser.evaluate(`document.querySelector(${JSON.stringify(dock)}) === null`), true);
		await browser.click('[aria-label="Show side panels"]');
		await aligned();
		await browser.size({ width: 1024, height: 768, phone: false });
		await aligned();
		assert.deepEqual(browser.errors, []);
	});
}

it("aligns the side panel with Chat below the window row", { skip: BROWSER_SKIP }, () => aligns([]));

// Another plugin's sidebar mounts the dock too.
it("aligns beside the Threads sidebar", { skip: BROWSER_SKIP || !existsSync(THREADS) }, () => aligns([THREADS]));

it("leaves a phone to Pi Roam's own views", { skip: BROWSER_SKIP }, async () => {
	await withWorld({ viewport: PHONE }, async (world) => {
		const { browser, page } = world;
		await world.model(["Done."]);
		await page.open(`/w/${await world.pi()}/${await world.thread("Thread")}`);
		await browser.wait('document.querySelector("[data-composer-field]") !== null');
		assert.equal(await browser.evaluate('document.querySelector("[data-side-dock]")'), null);
		assert.deepEqual(browser.errors, []);
	});
});

it("takes the Frame style's tabs", { skip: BROWSER_SKIP || !existsSync(THEMES) }, async () => {
	await withWorld({ plugins: [THEMES] }, async (world) => {
		const { browser, page } = world;
		await world.model(["Done."]);
		await world.server.host.root(
			async (ctx) => {
				const style = await ctx.get(MyPreferences, { key: "roman.themes.style" });
				await style.set({ version: 1, value: "frame" }, ctx);
			},
			context,
			{ principal: world.as },
		);
		await page.open(`/w/${await world.pi()}/${await world.thread("Thread")}`);
		const tab = "[data-side-dock-tab][data-active]";
		await browser.wait(
			`document.documentElement.dataset.romanStyle === "frame" && document.querySelector("${tab}") !== null`,
		);
		const css = (property: string) =>
			browser.evaluate<string>(`getComputedStyle(document.querySelector("${tab}")).${property}`);
		assert.match(await css("fontFamily"), /^"Geist Mono",/);
		assert.equal(await css("borderInlineEndWidth"), "0px");
		await world.shot("frame");
		assert.deepEqual(browser.errors, []);
	});
});
