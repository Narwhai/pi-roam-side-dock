// A real Pi with threads, for the browser tests.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import {
	Connection,
	closeTerminal,
	listTerminals,
	makeWorkspace,
	piEnvDaemons,
	Things,
} from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";

export { context };
export const ROOT = fileURLToPath(new URL("../", import.meta.url));

const PLUGINS = [ROOT, TEST_MODEL_PROVIDER];

/** A Pi with a page on it. */
export async function withWorld(
	options: { readonly viewport?: Viewport; readonly plugins?: readonly string[] },
	use: (world: PageWorld) => Promise<void>,
): Promise<void> {
	const page = await openPage(
		{
			plugins: [...PLUGINS, ...(options.plugins ?? [])],
			as: owner,
			viewport: options.viewport ?? { ...DESKTOP, width: 1500 },
			colorScheme: "dark",
		},
		context,
	);
	const world = new World(page.server, page.as);
	let pi: WorkspaceId | undefined;
	try {
		pi = await world.pi();
		await use(
			Object.assign(world, {
				page,
				browser: page.browser,
				shot: (name: string) => page.browser.screenshot(join(SHOTS, `side-dock-${name}.png`)),
			}),
		);
	} finally {
		await page.close(context);
		if (pi !== undefined) await closeTerminals(pi);
		world.clean();
	}
}

/** Closes the terminals test Pi `pi` leaves running: the machine keeps them on purpose when their Pi stops. */
async function closeTerminals(pi: WorkspaceId): Promise<void> {
	// The scope the terminals plugin keeps a Pi's terminals under: no other Pi's are in it.
	const scope = `pi.terminals.kept:${pi}`;
	const daemon = piEnvDaemons().local;
	if (daemon === undefined) return; // No daemon, no terminals.
	const connection = new Connection({ command: [daemon] });
	try {
		for (const { id } of await listTerminals(connection, scope)) await closeTerminal(connection, scope, id);
	} finally {
		await connection.close();
	}
}

export type PageWorld = World & {
	readonly page: OpenedPage;
	readonly browser: OpenedPage["browser"];
	readonly shot: (name: string) => Promise<void>;
};

type Server = Pick<OpenedPage["server"], "host">;
type Person = OpenedPage["as"];
type ServerCtx = Parameters<Parameters<Server["host"]["root"]>[0]>[0];

export class World {
	readonly server: Server;
	readonly as: Person;
	readonly folder = mkdtempSync(join(tmpdir(), "side-dock-test-"));
	constructor(server: Server, as: Person) {
		this.server = server;
		this.as = as;
	}
	clean(): void {
		rmSync(this.folder, { recursive: true, force: true });
	}

	/** Runs `use` as the server. */
	asServer<T>(use: (ctx: ServerCtx) => Promise<T>) {
		return this.server.host.root(use, context);
	}

	pi(): Promise<WorkspaceId> {
		return this.asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
	}

	by() {
		return { kind: "person", person: this.as.person } as const;
	}

	async project(name: string, folder = this.folder, make?: (folder: string) => void): Promise<WorkspaceId> {
		make?.(folder);
		const workspace = await this.pi();
		return this.asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			return (await makeWorkspace(things, Project, { workspace, name, input: { folder }, by: this.by() }, ctx))
				.workspace;
		});
	}

	async thread(name: string, where?: WorkspaceId, input: object = {}): Promise<WorkspaceId> {
		const workspace = where ?? (await this.pi());
		return this.asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			return (
				await makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace, name, input: { model: this.#model, ...input }, by: this.by() },
					ctx,
				)
			).workspace;
		});
	}

	/** A model provider answering `script` in turn; the threads made next run on it. */
	async model(script: readonly string[]): Promise<void> {
		const provider = await testModelProvider(
			this.server,
			{ workspace: await this.pi(), by: this.as, script },
			context,
		);
		this.#model = { provider, model: "faux-1" as ModelId, thinking: "off" };
	}
	#model: ModelChoice | undefined;
}
