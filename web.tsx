import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { DockFill, DockShell, DockTab, HideDock, ShowDock } from "./dock.tsx";
import { messages } from "./messages.ts";
import { dockPlugin } from "./plugin.ts";
import { DockPart } from "./web-plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	// The frame. Whichever sidebar is in use mounts its sections for the app's whole life, inside the window's title
	// row; a page hold would be outside it. The section draws nothing in the sidebar itself.
	self.contribute(CodingRailSections, [
		{ slot: "header", part: dockPlugin.id("frame"), order: 99, component: DockShell },
	]);
	self.contribute(SessionParts, [
		sidePart({
			token: DockPart,
			title: messages.message("dock"),
			icon: ViewColumn2Icon,
			component: DockTab,
			opens: "open",
			commands: DockFill,
		}),
	]);
	command(self, ShowDock);
	command(self, HideDock);
});
