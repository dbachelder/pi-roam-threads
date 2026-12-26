// The sessions with a message of the person's on its way: sent on this page, its run not reported yet. The server says a
// session works only once its worker does, which for a new session is as long as that takes to start.
//
// Pi Roam tells no plugin of a send, so this reads the page slot the transcript plugin counts each draft's sends in
// (its `draft.ts`, the same in 1.11 and 1.12). It is private there, so named here as `Pinned` is; a page slot is one per
// name and page. `test/sending.test.tsx` sends with the real composer, so a change of it there fails here.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useHost, useMe } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import type { SessionFacts } from "./grouping.ts";

/** What is read of a draft: how many sends it had, and whether one came back (refused, or its file didn't upload). */
export type Draft = {
	readonly sends: number;
	readonly failure: string | undefined;
	readonly restored: readonly { readonly send: number }[];
};

/** Whoever reads a part first makes it, so `initial` is the transcript's own, field by field. */
const Drafts = plugin("pi.transcript").pageSlot<Draft & { readonly live: undefined; readonly unsaved: boolean }>(
	"drafts",
	{ initial: { live: undefined, unsaved: false, failure: undefined, restored: [], sends: 0 } },
);

/** The main conversation of a session with no summary yet, as Pi Roam numbers it. */
const FIRST_MAIN = "1";

type Row = SessionFacts & {
	readonly row: WorkspaceId;
	readonly summary: Readonly<Record<string, unknown>> | null;
};

/** A session's sends as last looked at; `since`: when the one on its way was sent (`undefined`: none is). */
export type Sent = {
	readonly sends: number;
	readonly since: number | undefined;
	readonly touchedAt: number;
	/** When the message was first seen in the session. */
	readonly landedAt?: number | undefined;
};

/** A message in the session starts its run at once; one to the people in it starts none. */
const RUN_STARTS = 3_000;
/** The longest a send is believed to be on its way: a worker's start, a file's upload. */
const LONGEST = 120_000;
const LOOK_AGAIN = 500;

/** A session's sends now, from those `before` (`undefined`: not looked at yet). */
export function sentNow(before: Sent | undefined, draft: Draft, row: Omit<Row, "row">, now: number): Sent {
	const { sends } = draft;
	const { touchedAt, attention, summary } = row;
	// A new session's row may come after its first message was sent; any other's earlier sends are over.
	const first = before === undefined && sends > 0 && (summary === null || isNew(summary));
	const sent: Sent =
		first || (before !== undefined && sends > before.sends)
			? { sends, since: now, touchedAt }
			: (before ?? { sends, since: undefined, touchedAt });
	if (sent.since === undefined) return sent;
	const landedAt = sent.landedAt ?? (touchedAt > sent.touchedAt ? now : undefined);
	const over =
		attention === "working" ||
		draft.failure !== undefined ||
		draft.restored.length > 0 ||
		now - sent.since > LONGEST ||
		(landedAt !== undefined && now - landedAt > RUN_STARTS);
	return { ...sent, landedAt, since: over ? undefined : sent.since };
}

const isNew = (summary: Readonly<Record<string, unknown>>) => summary.run === "idle" && summary.answeredAt === 0;

/** `row` while its message, sent at `since`, is on its way: at work, and last spoken in then. */
export function asWorking<R extends SessionFacts>(row: R, since: number | undefined): R {
	if (since === undefined) return row;
	return { ...row, attention: "working", touchedAt: Math.max(row.touchedAt, since) };
}

const NONE: ReadonlyMap<WorkspaceId, number> = new Map();

/** The sessions of `rows` with a message on its way, each with when it was sent. */
export function useSending(rows: readonly Row[]): ReadonlyMap<WorkspaceId, number> {
	const host = useHost();
	const me = useMe();
	const person = me?.kind === "person" ? me.person : undefined;
	const [sending, setSending] = useState(NONE);
	const sent = useRef(new Map<WorkspaceId, Sent>());
	useEffect(() => {
		if (person === undefined) return;
		const drafts = rows.map((row) => {
			const main = row.summary?.main ?? FIRST_MAIN;
			return { row, draft: slotOf(host, Drafts, `${person}:${row.row}/${main}`) };
		});
		let timer: ReturnType<typeof setTimeout> | undefined;
		const look = () => {
			clearTimeout(timer);
			const going = new Map<WorkspaceId, number>();
			for (const { row, draft } of drafts) {
				const now = sentNow(sent.current.get(row.row), draft.read(), row, Date.now());
				sent.current.set(row.row, now);
				if (now.since !== undefined) going.set(row.row, now.since);
			}
			setSending((before) => (same(before, going) ? before : going));
			if (going.size > 0) timer = setTimeout(look, LOOK_AGAIN);
		};
		const stops = drafts.map(({ draft }) => draft.subscribe(look));
		look();
		return () => {
			clearTimeout(timer);
			for (const stop of stops) stop();
		};
	}, [host, person, rows]);
	return sending;
}

function same(a: ReadonlyMap<WorkspaceId, number>, b: ReadonlyMap<WorkspaceId, number>): boolean {
	return a.size === b.size && [...a].every(([row, since]) => b.get(row) === since);
}
