// The side panels in a real browser: they stay while the reader moves between threads and follow each one's folder.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BROWSER_SKIP } from "@earendil-works/pi-roam/v1/testing";
import { withWorld } from "./world.ts";

const JJ_PLUGIN = fileURLToPath(new URL("../../pi-roam-jj", import.meta.url));
const has = (selector: string) => `(document.querySelector(${JSON.stringify(selector)}) !== null)`;
const jj = "roman.jj.pane";
const terminals = "pi.terminals.pane";
const tab = (part: string) => `[role="tab"][data-side-dock-tab="${part}"]`;
const panel = (part: string) => `[role="tabpanel"][data-side-dock-panel="${part}"]`;
const menuItem = (part: string) => `[data-side-dock-choice="${part}"]`;
const width = `document.querySelector("[data-side-dock]").getBoundingClientRect().width`;

function repository(folder: string, title: string): void {
	mkdirSync(folder);
	const run = (...args: string[]) => execFileSync("jj", ["--quiet", ...args], { cwd: folder, stdio: "pipe" });
	run("git", "init", ".");
	writeFileSync(join(folder, "a.txt"), "a\n");
	run("commit", "-m", title);
}

it("keeps the tab and follows the thread's folder", { skip: BROWSER_SKIP || !existsSync(JJ_PLUGIN) }, async () => {
	await withWorld({ plugins: [JJ_PLUGIN] }, async (world) => {
		const { browser } = world;
		await world.model(["Done."]);
		const [one, two] = [join(world.folder, "one"), join(world.folder, "two")];
		repository(one, "First of one");
		repository(two, "First of two");
		const pi = await world.pi();
		const [onePlace, twoPlace] = [await world.project("one", one), await world.project("two", two)];
		const first = `${onePlace}/${await world.thread("In one", onePlace)}`;
		const second = `${twoPlace}/${await world.thread("In two", twoPlace)}`;
		const open = async (thread: string) => {
			await browser.evaluate(
				`(() => { const a = document.createElement("a"); a.href = "/w/${pi}/${thread}"; document.body.append(a); a.click(); a.remove(); })()`,
			);
		};
		const shown = async (part: string, text: string) => {
			await browser.wait(has(`${tab(part)}[aria-selected="true"]`));
			await browser.wait(`document.querySelector('${panel(part)}:not([hidden])')?.innerText.includes("${text}")`);
			const frame = await browser.box(panel(part));
			const dock = await browser.box("[data-side-dock]");
			assert.ok(Math.abs(frame.y + frame.height - dock.y - dock.height) < 2);
			assert.ok(frame.height > dock.height * 0.8, "the selected panel takes the full height");
		};
		await world.page.open(`/w/${pi}/${first}`);
		await shown(jj, "First of one");
		assert.equal((await browser.box(panel(terminals))).height, 0);
		await world.shot("dock");
		await browser.click(tab(terminals));
		await shown(terminals, "/one");
		assert.equal((await browser.box(panel(jj))).height, 0);
		assert.equal(await browser.evaluate(has("[data-side-dock] [data-terminals-item]")), false);

		// The same column, another repository; it never goes in between.
		await browser.evaluate(
			`(() => { const dock = document.querySelector("[data-side-dock]"); dock.dataset.same = ""; window.gone = 0; new MutationObserver(() => { if (!dock.isConnected) window.gone++; }).observe(document.body, { childList: true, subtree: true }); })()`,
		);
		await open(second);
		await shown(terminals, "/two");
		assert.equal(await browser.evaluate("window.gone"), 0);
		assert.equal(await browser.evaluate(has("[data-side-dock][data-same]")), true);

		// A terminal stays attached when we switch to JJ and back with the keyboard.
		const screen = "[data-side-dock] [data-terminal-screen]";
		await browser.click("[data-side-dock] [data-terminals-new]");
		await browser.wait(`document.querySelector("${screen}")?.textContent.length > 0`);
		await browser.evaluate(`document.querySelector("${screen}").dataset.same = ""`);
		await browser.click(tab(jj));
		await shown(jj, "First of two");
		for (const type of ["keyDown", "keyUp"]) {
			await browser.call("Input.dispatchKeyEvent", {
				type,
				key: "ArrowRight",
				code: "ArrowRight",
				windowsVirtualKeyCode: 39,
			});
		}
		await shown(terminals, "/two");
		assert.equal(await browser.evaluate(has(`${screen}[data-same]`)), true);
		await browser.type(screen, "echo $((1234+4321))");
		await browser.enter();
		await browser.wait(`document.querySelector("${screen}").textContent.includes("5555")`);
		await world.shot("dock-terminal");

		// Both the width and the selected tab survive a reload.
		const before = await browser.evaluate<number>(width);
		const edge = await browser.box("[data-side-dock-edge]");
		await browser.drag("[data-side-dock-edge]", edge.x + edge.width / 2 - 120, edge.y + edge.height / 2);
		const wide = await browser.evaluate<number>(width);
		assert.ok(Math.abs(wide - before - 120) < 3, `${before} to ${wide}`);
		await browser.reload();
		await shown(terminals, "/two");
		assert.equal(await browser.evaluate(width), wide);
		await browser.click('[aria-label="Hide side panels"]');
		await browser.wait(has("[data-side-dock=closed]"));
		await world.shot("dock-closed");
		await browser.click('[data-side-dock=closed] [aria-label="JJ"]');
		await shown(jj, "First of two");

		// Removing the active tab falls back to another; even an empty dock can be filled again.
		await browser.click("[data-side-dock-choose]");
		await browser.click(menuItem(jj));
		await shown(terminals, "/two");
		await browser.click(menuItem(terminals));
		await browser.wait(`document.querySelector("[data-side-dock]").innerText.includes("No panels chosen.")`);
		await browser.click(menuItem(jj));
		await shown(jj, "First of two");
		await browser.click(menuItem(terminals));
		await shown(terminals, "/two");
		await browser.escape();

		// The start screen has no folder: no column.
		await browser.click("[data-coding-new]");
		await browser.wait(`!${has("[data-side-dock]")}`);
		await world.shot("start");
		assert.deepEqual(browser.errors, []);
	});
});
