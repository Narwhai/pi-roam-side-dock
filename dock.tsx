// The side panels, a column at the window's right that stays while the reader moves between threads. Its frame is a
// section of the sidebar, which the coding app never unmounts; each thread fills it from its own view, so a panel works in the
// thread's folder and opens files in the thread's tabs. The panels are the ones a thread's "+" offers (JJ, Terminals…).
import { IconButton, Tabs, Text } from "@earendil-works/elanor-react";
import {
	CheckIcon,
	type Command,
	createPortal,
	DockToRightIcon,
	Menu,
	MoreHorizIcon,
	type OnPiece,
	useCommand,
	useMessages,
	useMessageText,
	useNarrowViewport,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useTitleRowRegion } from "@earendil-works/pi-roam/v1/web/chrome";
import { PaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { type SessionPart, SessionParts, type SideCommandsProps } from "@earendil-works/pi-roam/v1/web/transcript";
import {
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import styles from "./dock.module.css";
import { messages } from "./messages.ts";
import { dockPlugin } from "./plugin.ts";
import { DockActive, DockOpen, DockPanels, DockWidth } from "./web-plugin.ts";

type Side = Extract<SessionPart, { readonly slot: "side" }>;

/** How long the column waits for the next thread before it goes: moving between threads never closes it. */
const BETWEEN_MS = 700;

/** Where the frame and the threads' panels meet: whether a thread shows, and each panel's place in the frame. */
class Meeting {
	#threads = 0;
	#shown = false;
	#leaving: ReturnType<typeof setTimeout> | undefined;
	#places: ReadonlyMap<string, HTMLElement> = new Map();
	readonly #listeners = new Set<() => void>();

	readonly subscribe = (changed: () => void) => {
		this.#listeners.add(changed);
		return () => this.#listeners.delete(changed);
	};
	readonly shown = () => this.#shown;
	readonly places = () => this.#places;

	/** A thread's view is there until the returned call. */
	arrive(): () => void {
		this.#threads++;
		clearTimeout(this.#leaving);
		this.#show(true);
		return () => {
			this.#threads--;
			if (this.#threads === 0) this.#leaving = setTimeout(() => this.#show(false), BETWEEN_MS);
		};
	}

	place(part: string, element: HTMLElement | null): void {
		const next = new Map(this.#places);
		if (element === null) next.delete(part);
		else next.set(part, element);
		this.#places = next;
		this.#tell();
	}

	#show(shown: boolean): void {
		if (shown === this.#shown) return;
		this.#shown = shown;
		this.#tell();
	}
	#tell(): void {
		for (const changed of this.#listeners) changed();
	}
}
const meeting = new Meeting();

/** The side entries the reader may put in the column. */
function useSides(): readonly Side[] {
	const parts = useRegistry(SessionParts);
	return useMemo(
		() => (parts ?? []).filter((part): part is Side => part.slot === "side" && part.opens === "menu"),
		[parts],
	);
}

/** Use the first available tab if the saved one has been removed or its plugin isn't loaded here. */
function useTabs() {
	const sides = useSides();
	const [panels] = usePageSlot(DockPanels);
	const [preferred, select] = usePageSlot(DockActive);
	const chosen = useMemo(
		() => panels.flatMap((part) => sides.find((side) => side.part === part) ?? []),
		[panels, sides],
	);
	const active = chosen.some((side) => side.part === preferred) ? preferred : (chosen[0]?.part ?? null);
	return { chosen, active, select };
}

/** In a thread's view: its panels, drawn in the column's places with everything the view gives its own tabs. */
export function DockFill({ session, conversation }: SideCommandsProps<undefined>) {
	useLayoutEffect(() => meeting.arrive(), []);
	const places = useSyncExternalStore(meeting.subscribe, meeting.places);
	const { chosen, active } = useTabs();
	return chosen.map((side) => {
		const place = places.get(side.part);
		return place === undefined ? null : (
			<PaneShown key={side.part} value={active === side.part}>
				{createPortal(<Panel conversation={conversation} session={session} side={side} />, place)}
			</PaneShown>
		);
	});
}

function Panel({
	side: { component: Component },
	session,
	conversation,
}: { readonly side: Side } & Pick<SideCommandsProps<undefined>, "session" | "conversation">) {
	const [piece, setPiece] = useState<readonly string[]>([]);
	const onPiece = useCallback<OnPiece>((next) => setPiece(next), []);
	return <Component conversation={conversation} onPiece={onPiece} piece={piece} session={session} />;
}

export const ShowDock: Command = {
	id: dockPlugin.id("show-dock"),
	title: messages.message("showDock"),
	icon: DockToRightIcon,
	keys: ["mod+alt+b"],
};
export const HideDock: Command = {
	id: dockPlugin.id("hide-dock"),
	title: messages.message("hideDock"),
	icon: DockToRightIcon,
	keys: ["mod+alt+b"],
};

/** The column itself, beside the coding app's main area. A phone has none: its views show one at a time. */
export function DockShell() {
	const narrow = useNarrowViewport();
	const shown = useSyncExternalStore(meeting.subscribe, meeting.shown);
	const [app, setApp] = useState<Element | null>(null);
	useLayoutEffect(() => setApp(document.querySelector("[data-coding-app]")), []);
	return narrow || !shown || app === null ? null : createPortal(<Dock />, app);
}

const KEY_STEP = 16;

function Dock() {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const [open, setOpen] = usePageSlot(DockOpen);
	const [kept, keep] = usePageSlot(DockWidth);
	const [dragged, setDragged] = useState<number>();
	const element = useRef<HTMLElement>(null);
	const [titleRow, setTitleRow] = useState<HTMLDivElement | null>(null);
	// With an open dock, keep the window row for Chrome. The two tab bars then share the row below it.
	useTitleRowRegion(titleRow);
	const { chosen, active, select } = useTabs();
	useCommand(ShowDock, open ? undefined : () => setOpen(true));
	useCommand(HideDock, open ? () => setOpen(false) : undefined);
	const width = dragged ?? kept;
	const widthNow = () => element.current?.getBoundingClientRect().width ?? 0;
	const resize = (event: PointerEvent<HTMLElement>) => {
		if (event.button !== 0) return;
		const from = event.clientX;
		const start = widthNow();
		drag(event, (at, ended) => {
			const next = Math.max(0, start + from - at.clientX);
			setDragged(ended ? undefined : next);
			if (ended) keep(next);
		});
	};
	const resizeByKey = (event: KeyboardEvent<HTMLElement>) => {
		const step = { ArrowLeft: KEY_STEP, ArrowRight: -KEY_STEP }[event.key];
		if (step === undefined) return;
		event.preventDefault();
		keep(Math.max(0, widthNow() + step));
	};
	if (!open)
		return (
			<aside aria-label={t("dock")} className={styles.strip} data-side-dock="closed">
				<div className={styles.titleRow} />
				<IconButton
					aria-label={t("showDock")}
					hierarchy="tertiary"
					onClick={() => setOpen(true)}
					title={t("showDock")}
				>
					<span className={styles.mirrored}>
						<DockToRightIcon />
					</span>
				</IconButton>
				{chosen.map((side) => (
					<IconButton
						aria-label={text(side.title)}
						hierarchy="tertiary"
						key={side.part}
						onClick={() => {
							select(side.part);
							setOpen(true);
						}}
						title={text(side.title)}
					>
						<side.icon />
					</IconButton>
				))}
			</aside>
		);
	return (
		<aside
			aria-label={t("dock")}
			className={styles.dock}
			data-side-dock="open"
			ref={element}
			style={width === null ? undefined : ({ "--dock-width": `${width}px` } as CSSProperties)}
		>
			{/* biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern for a splitter. */}
			<div
				aria-label={t("resizeDock")}
				aria-orientation="vertical"
				aria-valuemin={0}
				aria-valuenow={Math.round(width ?? 0)}
				className={styles.edge}
				data-side-dock-edge=""
				onKeyDown={resizeByKey}
				onPointerDown={resize}
				role="separator"
				tabIndex={0}
			/>
			<div className={styles.titleRow}>
				<div aria-hidden="true" className={styles.reservedTitleRow} ref={setTitleRow} />
			</div>
			<Tabs.Root className={styles.tabs} onValueChange={select} value={active}>
				<header className={styles.bar} data-side-dock-bar="">
					{active === null ? (
						<Text className={styles.barTitle}>{t("dock")}</Text>
					) : (
						<Tabs.List activateOnFocus aria-label={t("dock")} className={styles.list}>
							{chosen.map((side) => (
								<Tabs.Tab
									className={styles.tab}
									data-side-dock-tab={side.part}
									key={side.part}
									ref={active === side.part ? reveal : undefined}
									title={text(side.title)}
									value={side.part}
								>
									<side.icon />
									<span>{text(side.title)}</span>
								</Tabs.Tab>
							))}
						</Tabs.List>
					)}
					<ChoosePanels />
					<IconButton
						aria-label={t("hideDock")}
						hierarchy="tertiary"
						onClick={() => setOpen(false)}
						title={t("hideDock")}
					>
						<span className={styles.mirrored}>
							<DockToRightIcon />
						</span>
					</IconButton>
				</header>
				{active === null ? <Text className={styles.none}>{t("noPanels")}</Text> : null}
				{chosen.map((side) => (
					<PanelFrame key={side.part} shown={side.part === active} side={side} />
				))}
			</Tabs.Root>
		</aside>
	);
}

/** Follows the pointer from `event` on until it lets go, `ended` on the last call. */
function drag(event: PointerEvent<HTMLElement>, moved: (at: globalThis.PointerEvent, ended: boolean) => void): void {
	event.preventDefault();
	const handle = event.currentTarget;
	handle.setPointerCapture(event.pointerId);
	const ending = new AbortController();
	const { signal } = ending;
	const end = (at: globalThis.PointerEvent) => {
		ending.abort();
		moved(at, true);
	};
	const move = (at: globalThis.PointerEvent) => moved(at, false);
	handle.addEventListener("pointermove", move, { signal });
	handle.addEventListener("pointerup", end, { signal });
	handle.addEventListener("pointercancel", end, { signal });
}

/** The tab list scrolls when there are more panels than fit beside the controls. */
function reveal(tab: HTMLElement | null) {
	if (!tab?.parentElement) return;
	const observer = new ResizeObserver(() => tab.scrollIntoView({ block: "nearest", inline: "nearest" }));
	observer.observe(tab.parentElement);
	return () => observer.disconnect();
}

/** Place the portal directly in the tab panel. JJ and Terminals ask to keep their state when another tab shows. */
function PanelFrame({ side, shown }: { readonly side: Side; readonly shown: boolean }) {
	const { part } = side;
	const place = useCallback((element: HTMLDivElement | null) => meeting.place(part, element), [part]);
	return (
		<Tabs.Panel
			className={styles.body}
			data-side-dock-panel={part}
			hidden={!shown}
			keepMounted={side.keepMounted}
			ref={place}
			value={part}
		/>
	);
}

/** Which panels the column has: each choice adds one at its end or takes it out. */
function ChoosePanels() {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const sides = useSides();
	const [chosen, choose] = usePageSlot(DockPanels);
	const [, select] = usePageSlot(DockActive);
	return (
		<Menu.Root>
			<Menu.Trigger
				render={<IconButton aria-label={t("dockPanels")} data-side-dock-choose="" hierarchy="tertiary" />}
			>
				<MoreHorizIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>
						{sides.map(({ part, title }) => {
							const on = chosen.includes(part);
							return (
								<Menu.Item
									aria-checked={on}
									closeOnClick={false}
									data-side-dock-choice={part}
									icon={on ? <CheckIcon /> : <span />}
									key={part}
									onClick={() => {
										choose((before) => (on ? before.filter((each) => each !== part) : [...before, part]));
										if (!on) select(part);
									}}
									role="menuitemcheckbox"
								>
									{text(title)}
								</Menu.Item>
							);
						})}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** The dock has no main-area tab: this is only drawn for an address naming it. */
export function DockTab() {
	const { t } = useMessages(messages);
	const [, setOpen] = usePageSlot(DockOpen);
	useEffect(() => setOpen(true), [setOpen]);
	return <Text>{t("dock")}</Text>;
}
