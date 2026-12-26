// Filing a session: its marks, written one after another (`MyMarks` sets one a call). `Filed` goes first, so a write
// that stops halfway leaves the session in a list that shows it (see `groupOf` for a snooze with no time yet).
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { FailedBefore, Filed, FiledAt, type Order, Pinned, SnoozedUntil } from "./contract.ts";
import type { SessionFacts } from "./grouping.ts";

/** The one call of `MyMarks` used here. */
export type SetMark = (
	args: {
		readonly workspace: WorkspaceId;
		readonly row: WorkspaceId;
		readonly mark: string;
		readonly value: boolean | number | string;
	},
	ctx: Context,
) => Promise<unknown>;

type Change = readonly [mark: { readonly name: string }, value: boolean | number | string];

async function write(set: SetMark, session: WorkspaceId, changes: readonly Change[], ctx: Context): Promise<void> {
	for (const [mark, value] of changes) await set({ workspace: session, row: session, mark: mark.name, value }, ctx);
}

export function snooze(
	set: SetMark,
	session: WorkspaceId,
	failed: boolean,
	until: number,
	ctx: Context,
	at: number = Date.now(),
) {
	return write(
		set,
		session,
		[
			[FailedBefore, failed],
			[Filed, "snoozed"],
			[FiledAt, at],
			[SnoozedUntil, until],
		],
		ctx,
	);
}

/** Settles it; as in T3 Code, that ends its snooze and its pin. */
export function settle(set: SetMark, session: WorkspaceId, facts: Pick<SessionFacts, "touchedAt">, ctx: Context) {
	// Never before its newest message, whose time is another machine's clock.
	return settleAt(set, session, Math.max(Date.now(), facts.touchedAt), ctx);
}

function settleAt(set: SetMark, session: WorkspaceId, at: number, ctx: Context) {
	return write(
		set,
		session,
		[
			[Filed, "settled"],
			[FiledAt, at],
			[SnoozedUntil, 0],
			[Pinned, false],
		],
		ctx,
	);
}

/** Back to the Inbox, standing at `at`. */
export function giveBack(set: SetMark, session: WorkspaceId, at: number, ctx: Context) {
	return write(
		set,
		session,
		[
			[Filed, "returned"],
			[FiledAt, at],
			[SnoozedUntil, 0],
		],
		ctx,
	);
}

export function pin(set: SetMark, session: WorkspaceId, pinned: boolean, ctx: Context) {
	return write(set, session, [[Pinned, pinned]], ctx);
}

/**
 * Does what the person asked the session's agent for, as of when they did: a wait that was over, a failure or a message
 * since then still brings the session back, however late their page opens.
 */
export function carryOut(set: SetMark, { session: id, action, until, at }: Order, ctx: Context): Promise<void> {
	// Cast: a session is a workspace, by the same id.
	const session = id as unknown as WorkspaceId;
	switch (action) {
		case "snooze":
			return snooze(set, session, false, until, ctx, at);
		case "settle":
			return settleAt(set, session, at, ctx);
		case "unsnooze":
		case "unsettle":
			return giveBack(set, session, at, ctx);
		case "pin":
		case "unpin":
			return pin(set, session, action === "pin", ctx);
	}
}
