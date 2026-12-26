// `organize` with an agent on a faux model: the order reaches the person who asked, a settle only once the run answered,
// and nobody who holds the server's objects gets at another person's.
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import {
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { MyOrders, type Order } from "../contract.ts";
import { endOf } from "../organize.ts";
import { INDEFINITE } from "../presets.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let plugin: string;
let t: TestServer;
let h: TestHarness;
let dan: PagePerson;
beforeEach(async () => {
	// Its own files alone: a test server refuses a plugin folder that has Pi Roam's own plugins under `node_modules`.
	plugin = await mkdtemp(join(tmpdir(), "threads-plugin-"));
	for (const name of await readdir(ROOT))
		if (/\.(ts|tsx|css|json|md)$/.test(name) && name !== "package-lock.json")
			await cp(join(ROOT, name), join(plugin, name));
	t = await testServer({ plugins: [plugin, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [plugin] }, context);
	dan = await owner(t, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await rm(plugin, { recursive: true, force: true });
	}
});

const organize = (args: string) =>
	fauxAssistantMessage(
		[
			fauxToolCall("codemode", {
				code: `return JSON.stringify(await tools.dbachelder__threads__tools__organize(${args}));`,
			}),
		],
		{ stopReason: "toolUse" },
	);
const says = (text: string) => fauxAssistantMessage([fauxText(text)]);

/** Dan's open orders once `test` holds. */
async function orders(test: (rows: readonly Order[]) => boolean): Promise<readonly Order[]> {
	return (await t.client(dan, context)).root(async (ctx) => {
		const mine = await ctx.get(MyOrders, {});
		return (await until(mine.orders, ({ rows }) => test(rows), within("the orders", ctx))).rows;
	}, context);
}

it("snoozes for the person who asked, until the time given, and a page takes the order away", async () => {
	h.respond([organize('{ action: "snooze", until: "2099-01-05T09:00:00+01:00" }'), says("Snoozed.")]);
	assert.equal((await h.ask("Snooze this", context)).status, "done");
	assert.match(h.results()[0]!.text, /2099-01-05T08:00:00\.000Z/);
	const [order] = await orders((rows) => rows.length === 1);
	assert.deepEqual([order!.action, order!.until], ["snooze", Date.parse("2099-01-05T08:00:00Z")]);
	await (await t.client(dan, context)).root(async (ctx) => {
		const { session, part, at } = order!;
		await (await ctx.get(MyOrders, {})).done({ session, part, at }, ctx);
	}, context);
	await orders((rows) => rows.length === 0);
});

it("settles once the run answered, and not when the agent took it back", async () => {
	h.respond([
		organize('{ action: "settle" }'),
		async () => {
			assert.deepEqual(await orders(() => true), []);
			return says("All done.");
		},
	]);
	await h.ask("We're done here", context);
	const [settled] = await orders((rows) => rows.length === 1);
	assert.equal(settled!.action, "settle");
	h.respond([organize('{ action: "settle" }'), organize('{ action: "unsettle" }'), says("Kept open.")]);
	await h.ask("Settle it. No, don't", context);
	const [kept] = await orders((rows) => rows[0]?.action !== "settle");
	assert.equal(kept!.action, "unsettle");
	assert.equal((await orders(() => true)).length, 1);
});

it("settles nothing when the run fails", async () => {
	h.respond([
		organize('{ action: "settle" }'),
		fauxAssistantMessage([], { stopReason: "error", errorMessage: "invalid request" }),
	]);
	assert.notEqual((await h.ask("We're done here", context)).status, "done");
	h.respond([says("Still here.")]);
	await h.ask("Hello?", context);
	assert.deepEqual(await orders(() => true), []);
});

it("reads a snooze's end, and refuses what it can't", () => {
	const now = Date.parse("2027-01-01T00:00:00Z");
	assert.equal(endOf("snooze", undefined, now), INDEFINITE);
	assert.equal(endOf("snooze", "2027-01-01T02:00:00+01:00", now), now + 3_600_000);
	assert.throws(() => endOf("snooze", "2027-01-05T09:00:00", now), /with a zone/);
	assert.throws(() => endOf("snooze", "tomorrow", now), /with a zone/);
	assert.throws(() => endOf("snooze", "2026-12-31T00:00:00Z", now), /over already/);
	assert.throws(() => endOf("settle", "2027-01-05T09:00:00Z", now), /snooze/);
});
