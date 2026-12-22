// Which group a session is in, and when a snooze is over: T3 Code's rules over a row's facts and marks.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EpochMs, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { FailedBefore, Filed, FiledAt, Pinned, SnoozedUntil } from "../contract.ts";
import { type Group, grouped, groupOf, nextWake, returnedAt, type SessionFacts } from "../grouping.ts";
import { INDEFINITE, presetsAt } from "../presets.ts";

const NOW = 1_000_000;
type Marks = SessionFacts["marks"];

function facts(marks: Marks, rest: { touchedAt?: number; attention?: SessionFacts["attention"] } = {}): SessionFacts {
	return { touchedAt: (rest.touchedAt ?? 100) as EpochMs, attention: rest.attention ?? "none", marks };
}
const snoozed = (until: number, more: Marks = {}): Marks => ({
	[Filed.name]: "snoozed",
	[FiledAt.name]: 500,
	[SnoozedUntil.name]: until,
	...more,
});
const settled: Marks = { [Filed.name]: "settled", [FiledAt.name]: 500 };
const pinned: Marks = { [Pinned.name]: true };

const CASES: readonly (readonly [string, SessionFacts, number | undefined, Group])[] = [
	["an idle session", facts({}), undefined, "inbox"],
	["a running session", facts({}, { attention: "working" }), undefined, "working"],
	["a running session that asked something", facts({}, { attention: "working" }), 200, "inbox"],
	["a pinned running session", facts(pinned, { attention: "working" }), undefined, "pinned"],
	["a snoozed pinned session", facts(snoozed(NOW + 1, pinned)), undefined, "snoozed"],
	["a snooze that ended", facts(snoozed(NOW)), undefined, "inbox"],
	["an answer while snoozed", facts(snoozed(NOW + 1), { touchedAt: 600 }), undefined, "snoozed"],
	["a question from before the snooze", facts(snoozed(NOW + 1)), 400, "snoozed"],
	["a question since the snooze", facts(snoozed(NOW + 1)), 600, "inbox"],
	["a failure while snoozed", facts(snoozed(NOW + 1), { attention: "failed" }), undefined, "inbox"],
	[
		"a failure from before the snooze",
		facts(snoozed(NOW + 1, { [FailedBefore.name]: true }), { attention: "failed" }),
		undefined,
		"snoozed",
	],
	["a settled session", facts(settled), undefined, "settled"],
	["a settled session spoken in since", facts(settled, { touchedAt: 600 }), undefined, "inbox"],
	["a settled session at work again", facts(settled, { touchedAt: 600, attention: "working" }), undefined, "working"],
	["a half-written snooze", facts({ [Filed.name]: "snoozed" }), undefined, "inbox"],
	["a half-written settle", facts({ [Filed.name]: "settled" }), undefined, "settled"],
];

describe("a session's group", () => {
	for (const [name, row, request, group] of CASES)
		it(`${name}: ${group}`, () => assert.equal(groupOf(row, request, NOW), group));
});

it("stores an ended snooze as a return at its wake time, an early wake at now, and nothing else", () => {
	assert.equal(returnedAt(facts(snoozed(NOW - 10)), undefined, NOW), NOW - 10);
	assert.equal(returnedAt(facts(snoozed(NOW + 10)), 600, NOW), NOW);
	assert.equal(returnedAt(facts(snoozed(NOW + 10)), undefined, NOW), undefined);
	assert.equal(returnedAt(facts({ [Filed.name]: "snoozed" }), undefined, NOW), undefined);
	assert.equal(returnedAt(facts(settled), undefined, NOW), undefined);
});

it("wakes next at the earliest snooze still ahead", () => {
	assert.equal(nextWake([facts(snoozed(NOW - 1)), facts(snoozed(NOW + 9)), facts(snoozed(NOW + 5))], NOW), NOW + 5);
	assert.equal(nextWake([facts({})], NOW), undefined);
});

it("lists a session once, a returned one where it came back", () => {
	const row = (id: string, each: SessionFacts): SessionFacts & { row: WorkspaceId } => ({
		...each,
		row: ids.workspace(id),
	});
	const old = row("old", facts({ [Filed.name]: "returned", [FiledAt.name]: 900 }));
	const recent = row("recent", facts({}, { touchedAt: 800 }));
	const { inbox } = grouped([recent, old, recent], new Map(), NOW);
	assert.deepEqual(
		inbox.map((each) => each.row),
		[old.row, recent.row],
	);
});

describe("the snooze choices", () => {
	const choices = (now: Date) => new Map(presetsAt(now.getTime()).map(({ id, until }) => [id, until]));

	it("on a Tuesday afternoon", () => {
		const at = choices(new Date(2026, 11, 22, 14, 0));
		assert.equal(at.get("evening"), new Date(2026, 11, 22, 18).getTime());
		assert.equal(at.get("tomorrow"), new Date(2026, 11, 23, 9).getTime());
		assert.equal(at.get("monday"), new Date(2026, 11, 28, 9).getTime());
		assert.equal(at.get("indefinite"), INDEFINITE);
	});

	it("leaves out an evening that has passed, and a Monday that is tomorrow", () => {
		const at = choices(new Date(2026, 11, 27, 20, 0));
		assert.equal(at.has("evening"), false);
		assert.equal(at.has("monday"), false);
	});

	it("means the next Monday on a Monday", () => {
		assert.equal(choices(new Date(2026, 11, 21, 8)).get("monday"), new Date(2026, 11, 28, 9).getTime());
	});
});
