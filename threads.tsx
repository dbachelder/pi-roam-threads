// The Threads tab's groups: Pinned and the Inbox at the top, the rest at the bottom. All are read while folded too, for
// the counts on their headers; a list has no count of its own, so one with pages left shows how many it has read, and
// a +.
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
import {
	filingOf,
	type Group,
	grouped,
	groupOf,
	nextWake,
	type Pending,
	returnedAt,
	type Waiting,
} from "./grouping.ts";
import { messages } from "./messages.ts";
import { threadsPlugin } from "./plugin.ts";
import { asWorking, useSending } from "./sending.ts";
import { type Machines, SessionRow, useMachineNames } from "./session-row.tsx";
import styles from "./threads.module.css";
import { useNow } from "./use-now.ts";
import { useWaiting } from "./use-waiting.ts";
import { WaitOver } from "./wait-over.tsx";
import { threadsWeb } from "./web-plugin.ts";

type Row = SelectionRow<WorkspaceId>;
type List<Of = Row> = PagedHold<Of>;
type More = (ctx: Context) => Promise<unknown>;

/** The lists' screen: the rail's own, so moving about in the app opens no new list. */
export const SCREEN = { screen: threadsPlugin.id("rail") };
const NO_READ = [] as const;

/** The person's folds, kept on this device; `null`: as the group starts. */
const Folds = threadsWeb.pageSlot<boolean | null>("fold", {
	initial: null,
	stored: { version: 1, schema: nullable(bool()) },
});

const rowsOf = <Of,>(list: List<Of>): readonly Of[] => (list.kind === "ready" ? list.rows : []);

/** Loads the next page of each of `lists` that has one; `undefined`: none has. */
function moreOf(...lists: readonly List<unknown>[]): More | undefined {
	const left = lists.flatMap((list) => (list.kind === "ready" && list.moreAfter ? [list.more] : []));
	return left.length === 0 ? undefined : (ctx) => Promise.all(left.map((more) => more(ctx)));
}

export function Threads({ model, pending }: { readonly model: RailModel; readonly pending: Pending }) {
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
	const settled = useSelection(SettledSessions, options);
	const archived = useArchived(root, SCREEN);
	const waiting = useWaiting();
	const lists = [unfiled, returned, revived, pinned, working, snoozed];
	const read = [...lists, settled].flatMap(rowsOf);
	const sending = useSending(read);
	// A settled session is in play again from the send on, before the server lists it so.
	const rows = [...lists.flatMap(rowsOf), ...rowsOf(settled).filter(({ row }) => sending.has(row))].map((row) =>
		asWorking(row, sending.get(row.row)),
	);
	const now = useNow(nextWake(rowsOf(snoozed), Date.now()));
	useReturns(rowsOf(snoozed), waiting, now);
	const groups = grouped(rows, waiting, now, pending);
	if (unfiled.kind === "unavailable") return <NotAvailable />;
	const failed = lists.find((list) => list.kind === "failed");
	const shared = { model, now, waiting, pending, machines };
	const moreInbox = moreOf(unfiled, returned, revived);
	const settledRows = grouped(
		rowsOf(settled).filter(({ row }) => !sending.has(row)),
		waiting,
		now,
	).settled;
	const archivedRows = rowsOf(archived).filter((row) => row.kind === SessionWorkspace.name);
	return (
		<>
			<ErrorLine text={failed?.kind === "failed" ? failed.error : undefined} />
			{groups.snoozed.map((row) => (
				<WaitOver key={row.row} row={row} />
			))}
			<div className={styles.groups} data-coding-pinned={root}>
				{groups.pinned.length === 0 ? null : (
					<Fold count={groups.pinned.length} group="pinned" more={moreOf(pinned)} root={root}>
						<Rows {...shared} rows={groups.pinned} />
					</Fold>
				)}
			</div>
			<div className={`${styles.groups} ${styles.places}`} data-coding-places={root}>
				<section aria-label={t("inbox")} data-threads-group="inbox">
					<Rows {...shared} rows={groups.inbox} />
					{groups.inbox.length === 0 && unfiled.kind === "ready" ? <Note text={t("inboxEmpty")} /> : null}
					{moreInbox === undefined ? null : <MoreButton more={moreInbox} />}
				</section>
				<div className={`${styles.groups} ${styles.bottom}`}>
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
					<Fold count={settledRows.length} group="settled" more={moreOf(settled)} root={root}>
						<Listed empty={t("settledEmpty")} list={settled} none={settledRows.length === 0}>
							<Rows {...shared} rows={settledRows} />
						</Listed>
					</Fold>
					<Fold count={archivedRows.length} group="archived" more={moreOf(archived)} root={root}>
						<Listed empty={t("archivedEmpty")} list={archived} none={archivedRows.length === 0}>
							<ul className={styles.archived}>
								{archivedRows.map((row) => (
									<ArchivedSession key={row.workspace} row={row} />
								))}
							</ul>
						</Listed>
					</Fold>
				</div>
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

/** The groups under a fold; the Inbox has none. */
type Folded = Exclude<Group, "inbox"> | "archived";

const STARTS_OPEN: ReadonlySet<Folded> = new Set(["pinned", "working"]);

/** A group under its fold: its name, how many it shows, and More below its rows. */
function Fold({
	root,
	group,
	count,
	more,
	children,
}: {
	readonly root: WorkspaceId;
	readonly group: Folded;
	readonly count?: number;
	readonly more?: More | undefined;
	readonly children: ReactNode;
}) {
	const { t } = useWords();
	const label = useId();
	const [chosen, setChosen] = usePageSlot(Folds, `${root} ${group}`);
	const open = chosen ?? STARTS_OPEN.has(group);
	return (
		<section aria-labelledby={label} data-threads-group={group}>
			<Button
				aria-expanded={open}
				className={styles.fold}
				hierarchy="tertiary"
				onClick={() => setChosen(!open)}
				{...(group === "archived" ? { "data-coding-archive-fold": "" } : {})}
			>
				<span id={label}>{t(group)}</span>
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
	readonly pending: Pending;
	readonly machines: Machines;
};

function Rows({ rows, now, waiting, pending, ...shared }: RowsProps & { readonly rows: readonly Row[] }) {
	return (
		<SideNavigation.Root>
			<SideNavigation.List className={styles.list}>
				{rows.map((row) => {
					const asked = waiting.get(row.row);
					const waits = pending.has(row.row);
					return (
						<SessionRow
							{...shared}
							asks={asked !== undefined}
							group={groupOf(row, asked, now, waits)}
							key={row.row}
							row={row}
							waits={waits}
						/>
					);
				})}
			</SideNavigation.List>
		</SideNavigation.Root>
	);
}

/** A list's rows, or why there are none; `none`: none of those read belong to the group. */
function Listed({
	list,
	none,
	empty,
	children,
}: {
	readonly list: List<unknown>;
	readonly none: boolean;
	readonly empty: string;
	readonly children: ReactNode;
}) {
	if (list.kind === "loading") return null;
	if (list.kind === "unavailable") return <NotAvailable />;
	if (list.kind === "failed") return <ErrorLine text={list.error} />;
	return none && !list.moreAfter ? <Note text={empty} /> : children;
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
		<li data-threads-archived={row.workspace}>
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
