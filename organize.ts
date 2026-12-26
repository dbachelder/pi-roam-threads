// `organize`: an agent files its own session (snooze, settle, pin) in the sidebar of the person who asked, as T3 Code's
// `t3_thread_organize` does. The marks are that person's to write, so the server keeps the order until their page has
// carried it out (`orders-server.ts`, `orders.tsx`).
//
// A settle waits for the run's end, as Pi Roam's own `archive` does: the run's answer would bring the session straight
// back. The tool only marks the run; its `afterRun` hook sends the order. A run that fails or is stopped settles nothing.
import {
	agentTool,
	type Context,
	described,
	epochNow,
	epochOf,
	invalid,
	obj,
	opt,
	type PersonId,
	str,
} from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	chord,
	defineDoc,
	type EntryId,
	GenerationTask,
	hook,
	LiveDoc,
} from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, type OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { AgentOrders, OrderAction, ThreadsToolsKind } from "./contract.ts";
import { threadsPlugin } from "./plugin.ts";
import { INDEFINITE } from "./presets.ts";

export const ORGANIZE_DESCRIPTION =
	'Threads: snooze, settle or pin this session in the sidebar of the person who asks ("snooze this until Friday", "/snooze", "we\'re done here").';

export const ORGANIZE_INSTRUCTIONS =
	"Only when a person asks: waiting or finishing is no reason to. Snooze until something happens: first Automation's " +
	"`wait`, then `snooze` with the same `until`; if the gate passed already, don't snooze. Say it is snoozed only once " +
	"this tool answered.";

/** The run that settles the session once it answered, by its first entry, and for whom; `run` null: none. */
const SettleDoc = defineDoc<{ run: EntryId | null; person: string }>({
	kind: threadsPlugin.id("settle"),
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial: () => ({ run: null, person: "" }),
	checkpointWhen: () => true,
});

export function organizeTool(harness: { readonly value: OpenHarness | undefined }) {
	return defineTool({
		name: agentTool(ThreadsToolsKind.name, "organize"),
		description:
			"Snoozes, settles or pins this session in the sidebar of the person whose message you are answering; nobody " +
			"else's changes. `snooze` hides it until `until`, or until they wake it without one; it comes back sooner if " +
			"you ask them something, fail, or a `wait` of yours is over. `settle` files it as done once this run ends " +
			"with your answer; a new message brings it back. `unsnooze` and `unsettle` return it to their Inbox (and " +
			"`unsettle` takes back a settle of this run). Only when asked to. Answers what was done.",
		parameters: obj({
			action: OrderAction,
			until: opt(
				described(
					str({ min: 1, max: 40 }),
					'Only with `snooze`: when it ends, a future ISO date-time with its zone ("2027-01-05T09:00:00+01:00").',
				),
			),
		}),
		structuredOutputSchema: obj({ done: str(), until: opt(str()) }),
		scope: "main",
		execute: async ({ action, until }, api, context) => {
			const end = endOf(action, until);
			const person = await askedBy(harness.value, api.conversationId, context);
			if (person === undefined)
				throw invalid(
					"args",
					"threads: no person has written in this session, so there is no sidebar to file it in",
				);
			// Whatever files it anew takes back a settle this run asked for before.
			if (action !== "pin" && action !== "unpin")
				await api.commit(async (tx) => {
					const run = (await tx.doc(LiveDoc, api.conversationId)).run?.first;
					if (action === "settle" && run === undefined)
						throw invalid("args", "threads: this run can't be marked to settle");
					Object.assign(await tx.doc(SettleDoc, api.conversationId), {
						run: action === "settle" ? run : null,
						person,
					});
				}, context);
			if (action === "settle") return answered({ done: "settles when this run ends" });
			await orderFor(person, action, end, context);
			if (action !== "snooze") return answered({ done: action });
			return answered({
				done: "snoozed",
				until: end >= INDEFINITE ? "until they wake it" : new Date(end).toISOString(),
			});
		},
	});
}

/** Sends the settle a run was marked with, once it answered. */
export const settleHook = hook(GenerationTask, {
	afterRun: async ({ first }, api, context) => {
		const mark = await api.snapshot(SettleDoc, api.conversationId, context);
		// Cast: the tool stored the id of an input's author.
		if (mark?.run === first) await orderFor(mark.person as PersonId, "settle", 0, context);
		return undefined;
	},
});

/** `until` as a time: the date-time's, else never for a snooze and 0 for the rest. */
export function endOf(action: OrderAction, until: string | undefined, now: number = epochNow()): number {
	if (action !== "snooze") {
		if (until !== undefined) throw invalid("args", "threads: `until` goes with `snooze` only");
		return 0;
	}
	if (until === undefined) return INDEFINITE;
	const at = /T.*(?:Z|[+-]\d\d:?\d\d)$/i.test(until) ? Date.parse(until) : Number.NaN;
	if (Number.isNaN(at))
		throw invalid("args", `threads: "${until}" is no ISO date-time with a zone, as in 2027-01-05T09:00:00+01:00`);
	if (at <= now) throw invalid("args", `threads: ${until} is over already: give a later time`);
	return Math.min(at, INDEFINITE);
}

const orderFor = (person: PersonId, action: OrderAction, until: number, context: Context) =>
	chord(async (ctx) => (await ctx.get(AgentOrders, {})).ask({ person, action, until: epochOf(until) }, ctx), context);

const PAGE = 50;

/** The person who wrote last in `conversation`: the harness wrote each input's author, so no agent names another. */
async function askedBy(harness: OpenHarness | undefined, id: ConversationId, context: Context) {
	const conversation = await harness?.durable.conversation(id, context);
	if (conversation === undefined) return undefined;
	let cursor: Awaited<ReturnType<typeof conversation.entries>>["next"];
	do {
		const page = await conversation.entries({ order: "descending" }, PAGE, cursor, context);
		for (const entry of page.items) {
			const author = inputAuthor(entry);
			if (author?.kind === "person") return author.person;
		}
		cursor = page.next;
	} while (cursor !== undefined);
	return undefined;
}
