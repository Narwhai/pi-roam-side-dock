import { arr, bool, nullable, num, str } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";

/** The plugin's names on the page. */
const dockWeb = plugin("roman.side-dock");

/** The dock on this device: whether it shows, how wide, which tabs and which one is active. */
export const DockOpen = dockWeb.pageSlot<boolean>("open", {
	initial: true,
	stored: { version: 1, schema: bool() },
});
export const DockWidth = dockWeb.pageSlot<number | null>("width", {
	initial: null,
	stored: { version: 1, schema: nullable(num()) },
});
export const DockPanels = dockWeb.pageSlot<readonly string[]>("panels", {
	initial: ["roman.jj.pane", "pi.terminals.pane"],
	stored: { version: 1, schema: arr(str()) },
});
export const DockActive = dockWeb.pageSlot<string | null>("active", {
	initial: null,
	stored: { version: 1, schema: nullable(str()) },
});

/** The session view's part that fills the dock: never a tab of its own. */
export const DockPart = dockWeb.sidePart<undefined>("dock");
