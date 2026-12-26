// The rail's tabs, on page stand-ins: a section that asks for a tab gets one between Threads and Projects and leaves
// Projects; without such a section, or once it is gone, the rail has its own two and shows Threads. A section that tells
// which sessions wait moves them between Working and the Inbox.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	type MessageData,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf, ViewHostProvider } from "@earendil-works/pi-roam/v1/web";
import { type RailModel, RailRowView } from "@earendil-works/pi-roam/v1/web/coding";
import { waitFor } from "@testing-library/dom";
import { userEvent } from "@testing-library/user-event";
import { act, useEffect } from "react";
import { UnfiledSessions } from "../contract.ts";
import { ThreadsRail } from "../rail.tsx";

const pi = ids.workspace("pi");
/** Any plugin's text: what the tab is called doesn't matter here. */
const TITLE = { ns: "acme.jobs", key: "jobs", args: [], text: "Jobs" } as unknown as MessageData;

const PLACES = { slot: "body", part: "pi.coding.places", order: 50, component: () => <p>The places</p> };
const JOBS = {
	slot: "body",
	part: "acme.jobs.section",
	order: 20,
	component: () => <p>The section</p>,
	tab: { title: TITLE, component: () => <p>The tab</p> },
};

let page: PageStandIns;
afterEach(() => page.close(context));

function draw(sections: readonly object[]): void {
	const model = {
		root: pi,
		sections,
		offersAny: () => false,
		source: {
			useName: () => ({ kind: "ready", value: "Root" }),
			useFacts: () => ({ kind: "loading" }),
		},
	} as unknown as RailModel;
	page.render(
		<ViewHostProvider value={{ open: () => {} }}>
			<ThreadsRail model={model} />
		</ViewHostProvider>,
	);
}

const tabs = () => [...document.querySelectorAll<HTMLElement>("[role=tab]")];
const shown = () => document.querySelector("[data-coding-browse]")?.textContent ?? "";
const chosen = () => tabs().findIndex((tab) => tab.getAttribute("aria-selected") === "true");

it("gives a section its own tab between Threads and Projects, and takes it away with the section", async () => {
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root" },
			answers: () => null,
			components: [componentOf(RailRowView, ({ row }) => <span>{row.name}</span>)],
			builtIns: ["things", "transcript", "mentions", "preferences"],
		},
		context,
	);
	const user = userEvent.setup();
	draw([JOBS, PLACES]);
	await waitFor(() => assert.equal(tabs().length, 3));
	assert.equal(chosen(), 0);
	await user.click(tabs()[2]!);
	await waitFor(() => assert.equal(shown(), "The places"));
	await user.click(tabs()[1]!);
	await waitFor(() => assert.equal(shown(), "The tab"));
	draw([PLACES]);
	await waitFor(() => assert.equal(tabs().length, 2));
	assert.equal(chosen(), 0);
	assert.doesNotMatch(shown(), /The tab/);
});

it("has a session a section says is waiting in Working, and back in the Inbox once it isn't", async () => {
	const session = ids.workspace("waits");
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				children: [
					{
						kind: SessionWorkspace.name,
						workspace: session,
						name: "Waits",
						facts: { touchedAt: 500 as EpochMs },
					},
				],
			},
			selections: [{ selection: UnfiledSessions, workspace: pi, rows: [session] }],
			answers: () => null,
			components: [componentOf(RailRowView, ({ row }) => <span data-row="">{row.name}</span>)],
			builtIns: ["things", "transcript", "mentions", "preferences"],
		},
		context,
	);
	let tell: ((sessions: ReadonlySet<WorkspaceId>) => void) | undefined;
	const waits = ({ onChange }: { readonly onChange: (sessions: ReadonlySet<WorkspaceId>) => void }) => {
		useEffect(() => {
			tell = onChange;
			onChange(new Set([session]));
		}, [onChange]);
		return null;
	};
	const groupsWith = () =>
		[...document.querySelectorAll("[data-threads-group]")]
			.filter((group) => group.querySelector("[data-row]") !== null)
			.map((group) => group.getAttribute("data-threads-group"));
	draw([{ ...JOBS, waits }, PLACES]);
	await waitFor(() => assert.deepEqual(groupsWith(), ["working"]));
	act(() => tell?.(new Set()));
	await waitFor(() => assert.deepEqual(groupsWith(), ["inbox"]));
});
