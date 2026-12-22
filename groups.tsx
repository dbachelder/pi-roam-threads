// The rail's groups: Pinned, Inbox, Working and Snoozed over pooled lists, then Settled and Archived, each read only
// while open.
import { Button, SideNavigation, Text } from "@earendil-works/elanor-react";
import {
	type ArchivedRow,
	bool,
	type Context,
	MyMarks,
	nullable,
	type SelectionRow,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	KeyboardArrowDownIcon,
	NotAvailable,
	type PagedHold,
	useAction,
	useArchived,
	useHeld,
	useLinks,
	useMessages,
	usePageSlot,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useEffect, useId, useRef } from "react";
import {
	PinnedSessions,
	ReturnedSessions,
	RevivedSessions,
	SettledSessions,
	SnoozedSessions,
	UnfiledSessions,
	WorkingSessions,
} from "./contract.ts";
import { giveBack } from "./filing.ts";
import { filingOf, type Group, grouped, groupOf, nextWake, returnedAt, type Waiting } from "./grouping.ts";
import styles from "./groups.module.css";
import { messages } from "./messages.ts";
import { sessionGroupsPlugin } from "./plugin.ts";
import { type Machines, SessionRow, useMachineNames } from "./session-row.tsx";
import { useNow } from "./use-now.ts";
import { useWaiting } from "./use-waiting.ts";
import { sessionGroupsWeb } from "./web-plugin.ts";

type Row = SelectionRow<WorkspaceId>;
type List = PagedHold<Row>;
type More = (ctx: Context) => Promise<unknown>;

/** The lists' screen: the rail's own, so moving about in the app opens no new list. */
const SCREEN = { screen: sessionGroupsPlugin.id("rail") };
const NO_READ = [] as const;

/** The person's folds, kept on this device; `null`: as the group starts. */
const Folds = sessionGroupsWeb.pageSlot<boolean | null>("fold", {
	initial: null,
	stored: { version: 1, schema: nullable(bool()) },
});

const rowsOf = (list: List): readonly Row[] => (list.kind === "ready" ? list.rows : []);

/** Loads the next page of each of `lists` that has one; `undefined`: none has. */
function moreOf(...lists: readonly List[]): More | undefined {
	const left = lists.flatMap((list) => (list.kind === "ready" && list.moreAfter ? [list.more] : []));
	return left.length === 0 ? undefined : (ctx) => Promise.all(left.map((more) => more(ctx)));
}

export function Groups({ model }: { readonly model: RailModel }) {
	const { t } = useWords();
	const { root } = model;
	const machines = useMachineNames(root);
	const options = { workspace: root, ...SCREEN };
	const unfiled = useSelection(UnfiledSessions, options);
	const returned = useSelection(ReturnedSessions, options);
	const revived = useSelection(RevivedSessions, options);
	const pinned = useSelection(PinnedSessions, options);
	const working = useSelection(WorkingSessions, options);
	const snoozed = useSelection(SnoozedSessions, options);
	const waiting = useWaiting();
	const lists = [unfiled, returned, revived, pinned, working, snoozed];
	const rows = lists.flatMap(rowsOf);
	const now = useNow(nextWake(rowsOf(snoozed), Date.now()));
	useReturns(rowsOf(snoozed), waiting, now);
	const groups = grouped(rows, waiting, now);
	if (unfiled.kind === "unavailable") return <NotAvailable />;
	const failed = lists.find((list) => list.kind === "failed");
	const shared = { model, now, waiting, machines };
	return (
		<>
			<ErrorLine text={failed?.kind === "failed" ? failed.error : undefined} />
			<div className={styles.groups} data-coding-pinned={root}>
				{groups.pinned.length === 0 ? null : (
					<Fold count={groups.pinned.length} group="pinned" more={moreOf(pinned)} root={root}>
						<Rows {...shared} rows={groups.pinned} />
					</Fold>
				)}
			</div>
			<div className={styles.groups} data-coding-places={root}>
				<Fold count={groups.inbox.length} group="inbox" more={moreOf(unfiled, returned, revived)} root={root}>
					<Rows {...shared} rows={groups.inbox} />
					{groups.inbox.length === 0 && unfiled.kind === "ready" ? <Note text={t("inboxEmpty")} /> : null}
				</Fold>
				{groups.working.length === 0 ? null : (
					<Fold count={groups.working.length} group="working" more={moreOf(working)} root={root}>
						<Rows {...shared} rows={groups.working} />
					</Fold>
				)}
				{groups.snoozed.length === 0 ? null : (
					<Fold count={groups.snoozed.length} group="snoozed" more={moreOf(snoozed)} root={root}>
						<Rows {...shared} rows={groups.snoozed} />
					</Fold>
				)}
				<Fold group="settled" root={root}>
					<Settled {...shared} />
				</Fold>
				<Fold group="archived" root={root}>
					<Archived root={root} />
				</Fold>
			</div>
		</>
	);
}

const useWords = () => useMessages(messages);

/** Stores each snooze that is over as a return, once: the group already shows it, and a refused write isn't repeated. */
function useReturns(rows: readonly Row[], waiting: Waiting, now: number): void {
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(marks);
	const asked = useRef(new Set<string>());
	useEffect(() => {
		if (marks === undefined) return;
		for (const row of rows) {
			const at = returnedAt(row, waiting.get(row.row), now);
			const key = `${row.row} ${filingOf(row).until}`;
			if (at === undefined || asked.current.has(key)) continue;
			asked.current.add(key);
			void overlap((ctx) => giveBack((args, each) => marks.plain.set(args, each), row.row, at, ctx));
		}
	}, [marks, overlap, rows, waiting, now]);
}

const STARTS_OPEN: ReadonlySet<Group | "archived"> = new Set(["pinned", "inbox", "working"]);

/** A group under its fold: its name, how many it shows, and More below its rows. */
function Fold({
	root,
	group,
	count,
	more,
	children,
}: {
	readonly root: WorkspaceId;
	readonly group: Group | "archived";
	readonly count?: number;
	readonly more?: More | undefined;
	readonly children: ReactNode;
}) {
	const { t } = useWords();
	const label = useId();
	const [chosen, setChosen] = usePageSlot(Folds, `${root} ${group}`);
	const open = chosen ?? STARTS_OPEN.has(group);
	return (
		<section aria-labelledby={label} data-session-group={group}>
			<Button
				aria-expanded={open}
				className={styles.fold}
				hierarchy="tertiary"
				onClick={() => setChosen(!open)}
				{...(group === "archived" ? { "data-coding-archive-fold": "" } : {})}
			>
				<span className={styles.title} id={label}>
					{t(group)}
				</span>
				{count === undefined || count === 0 ? null : (
					<span className={styles.count}>{more === undefined ? count : `${count}+`}</span>
				)}
				<span aria-hidden className={styles.chevron}>
					<KeyboardArrowDownIcon />
				</span>
			</Button>
			{open ? children : null}
			{open && more !== undefined ? <MoreButton more={more} /> : null}
		</section>
	);
}

function MoreButton({ more }: { readonly more: More }) {
	const { t } = useWords();
	const action = useAction();
	return (
		<>
			<Button className={styles.more} hierarchy="tertiary" onClick={() => void action.run(more)}>
				{t("more")}
			</Button>
			<ErrorLine text={action.error} />
		</>
	);
}

function Note({ text }: { readonly text: string }) {
	return <Text className={styles.note}>{text}</Text>;
}

type RowsProps = {
	readonly model: RailModel;
	readonly now: number;
	readonly waiting: Waiting;
	readonly machines: Machines;
};

function Rows({ rows, now, waiting, ...shared }: RowsProps & { readonly rows: readonly Row[] }) {
	return (
		<SideNavigation.Root>
			<SideNavigation.List className={styles.list}>
				{rows.map((row) => {
					const asked = waiting.get(row.row);
					const group = groupOf(row, asked, now);
					return <SessionRow {...shared} asks={asked !== undefined} group={group} key={row.row} row={row} />;
				})}
			</SideNavigation.List>
		</SideNavigation.Root>
	);
}

function Settled(props: RowsProps) {
	const { t } = useWords();
	const list = useSelection(SettledSessions, { workspace: props.model.root, ...SCREEN });
	if (list.kind === "loading") return null;
	if (list.kind === "unavailable") return <NotAvailable />;
	if (list.kind === "failed") return <ErrorLine text={list.error} />;
	const { settled } = grouped(list.rows, props.waiting, props.now);
	const more = moreOf(list);
	return (
		<>
			<Rows {...props} rows={settled} />
			{settled.length === 0 && more === undefined ? <Note text={t("settledEmpty")} /> : null}
			{more === undefined ? null : <MoreButton more={more} />}
		</>
	);
}

/** The archived sessions; the project tree's Archive has the places too. */
function Archived({ root }: { readonly root: WorkspaceId }) {
	const { t } = useWords();
	const list = useArchived(root, SCREEN);
	if (list.kind === "loading") return null;
	if (list.kind === "unavailable") return <NotAvailable />;
	if (list.kind === "failed") return <ErrorLine text={list.error} />;
	const sessions = list.rows.filter((row) => row.kind === SessionWorkspace.name);
	return (
		<>
			<ul className={styles.archived}>
				{sessions.map((row) => (
					<ArchivedSession key={row.workspace} row={row} />
				))}
			</ul>
			{sessions.length === 0 && !list.moreAfter ? <Note text={t("archivedEmpty")} /> : null}
			{list.moreAfter ? <MoreButton more={list.more} /> : null}
		</>
	);
}

/** An archived session can't be opened: a press restores it first. Plain text where its place gives no Move. */
function ArchivedSession({ row }: { readonly row: ArchivedRow }) {
	const { t } = useWords();
	const links = useLinks();
	const place = useWorkspace(row.parent, NO_READ);
	const held = place.kind === "ready" ? place.held : undefined;
	const action = useAction(held);
	const move = held?.can.move;
	const line = (
		<>
			<span className={styles.name}>{row.name}</span>
			<TimeAgo at={row.archivedAt} />
		</>
	);
	return (
		<li data-session-groups-archived={row.workspace}>
			{move === undefined ? (
				<span className={styles.archivedLine}>{line}</span>
			) : (
				<Button
					aria-label={t("restore", row.name)}
					className={styles.archivedLine}
					hierarchy="tertiary"
					onClick={() =>
						void action.run(async (ctx) => {
							await move.archiveWorkspace({ workspace: row.workspace, archived: false }, ctx);
							links.open({ kind: "workspace", workspace: row.workspace });
						})
					}
					pending={action.pending}
				>
					{line}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</li>
	);
}
