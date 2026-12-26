// A send moves its session to Working at once, before the server says it works: with Pi Roam's own composer, whose
// private count of sends `sending.ts` reads.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs, type SessionId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { type RailModel, RailRowView } from "@earendil-works/pi-roam/v1/web/coding";
import { Composer, type ComposerHandle } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import { createRef } from "react";
import { Filed, FiledAt, SettledSessions, UnfiledSessions, WorkingSessions } from "../contract.ts";
import { useMarksForMenus } from "../marks-held.ts";
import { type Draft, type Sent, sentNow } from "../sending.ts";
import { Threads } from "../threads.tsx";

const pi = ids.workspace("pi");
const idle = ids.workspace("idle");
const done = ids.workspace("done");

/** No session waits. */
const NONE: ReadonlySet<typeof idle> = new Set();

let page: PageStandIns;

const namesIn = (group: string) =>
	[...document.querySelectorAll(`[data-threads-group="${group}"] [data-row]`)].map((row) => row.textContent);

function Rail({ model }: { readonly model: RailModel }) {
	useMarksForMenus();
	return <Threads model={model} pending={NONE} />;
}

/** The sidebar beside the composer of `session`, whose sends answer as `send` does. */
async function sendIn(session: typeof idle, send: () => Promise<unknown>): Promise<void> {
	const kind = SessionWorkspace.name;
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				children: [
					{ kind, workspace: idle, name: "Idle", facts: { touchedAt: 500 as EpochMs } },
					{
						kind,
						workspace: done,
						name: "Done",
						facts: { touchedAt: 500 as EpochMs },
						marks: { [Filed.name]: "settled", [FiledAt.name]: 1000 },
					},
				],
			},
			selections: [
				{ selection: UnfiledSessions, workspace: pi, rows: [idle] },
				{ selection: SettledSessions, workspace: pi, rows: [done] },
				{ selection: WorkingSessions, workspace: pi, rows: [] },
			],
			answers: () => null,
			components: [componentOf(RailRowView, ({ row }) => <span data-row="">{row.name}</span>)],
			builtIns: ["things", "transcript", "mentions", "preferences"],
		},
		context,
	);
	const source = { useName: () => ({ kind: "ready", value: "Root" }) };
	const composer = createRef<ComposerHandle>();
	page.render(
		<>
			<Rail model={{ root: pi, source } as unknown as RailModel} />
			<Composer
				draft={`${session}/1`}
				ref={composer}
				send={send}
				slots={[]}
				where={{ workspace: session, session: session as unknown as SessionId }}
			/>
		</>,
	);
	await waitFor(() => {
		assert.deepEqual(namesIn("inbox"), ["Idle"]);
		assert.ok(composer.current !== null);
	});
	composer.current?.fill("Go on");
	const button = await page.screen.findByRole("button", { name: /^Send/ });
	await waitFor(() => assert.equal((button as HTMLButtonElement).disabled, false));
	await page.user.click(button);
}

describe("a send", () => {
	afterEach(() => page.close(context));

	it("moves its session from the Inbox to Working while it is on its way", async () => {
		await sendIn(idle, () => new Promise(() => {}));
		await waitFor(() => assert.deepEqual(namesIn("working"), ["Idle"]));
		assert.deepEqual(namesIn("inbox"), []);
	});

	it("moves a settled session to Working too", async () => {
		await sendIn(done, () => new Promise(() => {}));
		await waitFor(() => assert.deepEqual(namesIn("working"), ["Done"]));
		assert.deepEqual(namesIn("inbox"), ["Idle"]);
	});

	it("that is refused puts its session back", async () => {
		const answer = Promise.withResolvers<never>();
		await sendIn(idle, () => answer.promise);
		await waitFor(() => assert.deepEqual(namesIn("working"), ["Idle"]));
		answer.reject(new Error("No"));
		await waitFor(() => assert.deepEqual(namesIn("inbox"), ["Idle"]));
		assert.deepEqual(namesIn("working"), []);
	});
});

describe("whether a message is on its way", () => {
	const draft = (sends: number): Draft => ({ sends, failure: undefined, restored: [] });
	const row = (touchedAt: number, attention: "none" | "working" = "none", answeredAt = 0) => ({
		touchedAt: touchedAt as EpochMs,
		attention,
		marks: {},
		summary: { run: "idle", answeredAt },
	});
	const going: Sent = { sends: 1, since: 1000, touchedAt: 100 };

	it("a new session's first one is, though its row came later", () => {
		assert.equal(sentNow(undefined, draft(1), row(100), 1000).since, 1000);
	});
	it("an older session's earlier ones aren't", () => {
		assert.equal(sentNow(undefined, draft(3), row(100, "none", 90), 1000).since, undefined);
	});
	it("is over once the session works, and stays over after the run", () => {
		const working = sentNow(going, draft(1), row(1100, "working"), 1200);
		assert.equal(working.since, undefined);
		assert.equal(sentNow(working, draft(1), row(1300), 1400).since, undefined);
	});
	it("is over soon after it arrived without starting a run", () => {
		const landed = sentNow(going, draft(1), row(1100), 1200);
		assert.equal(landed.since, 1000);
		assert.equal(sentNow(landed, draft(1), row(1100), 5000).since, undefined);
	});
	it("is given up after two minutes", () => {
		assert.equal(sentNow(going, draft(1), row(100), 100_000).since, 1000);
		assert.equal(sentNow(going, draft(1), row(100), 122_000).since, undefined);
	});
});
