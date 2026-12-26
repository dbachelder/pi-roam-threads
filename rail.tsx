// The coding app's rail with tabs: Threads, one for each section that asks for its own (`RailTab`), and the project tree
// with whatever else plugins add to the rail.
// Replacing `RailView` replaces its "+ New" as well, so that is drawn here too.
import { Button, Heading, IconButton, Stack, Tabs } from "@earendil-works/elanor-react";
import { type KindName, type MessageData, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AddIcon,
	AddThing,
	Menu,
	MoreHorizIcon,
	useLinks,
	useMessages,
	useMessageText,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import { type ComponentType, type ReactNode, useCallback, useMemo, useState } from "react";
import type { Pending } from "./grouping.ts";
import { useLastProject } from "./last-project.ts";
import { useMarksForMenus } from "./marks-held.ts";
import { messages } from "./messages.ts";
import { Orders } from "./orders.tsx";
import { SnoozeSheet } from "./snooze-sheet.tsx";
import styles from "./threads.module.css";
import { Threads } from "./threads.tsx";
import { threadsWeb } from "./web-plugin.ts";

/**
 * A rail section that asks for a tab of its own between Threads and Projects: the tab's title, and what it draws there
 * instead of the section. A shape rather than a registry, so neither plugin needs the other: any plugin's section may
 * carry it (the Automation plugin's does, `rail-section.tsx` there), and the coding app's own rail draws the section.
 */
type RailTab = CodingRailSection & {
	readonly tab: { readonly title: MessageData; readonly component: ComponentType<{ readonly root: WorkspaceId }> };
};

/**
 * A rail section that knows which sessions' agents wait for something: `waits` is mounted, showing nothing, and tells
 * `onChange` each time they change. Such a session counts as working. A shape, for `RailTab`'s reason.
 */
type RailWaits = CodingRailSection & {
	readonly waits: ComponentType<{ readonly onChange: (sessions: Pending) => void }>;
};

const hasWaits = (section: CodingRailSection): section is RailWaits =>
	(section as Partial<RailWaits>).waits !== undefined;

const isTab = (section: CodingRailSection): section is RailTab =>
	section.slot === "body" && (section as Partial<RailTab>).tab !== undefined;

/** The view the person chose on this device: "threads", "tree" or a section's `part`, which may be gone since. */
const Shown = threadsWeb.pageSlot<string>("view", {
	initial: "threads",
	stored: { version: 1, schema: str({ max: 256 }) },
});

export function ThreadsRail({ model }: { readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const [chosen, setView] = usePageSlot(Shown);
	const { root, sections } = model;
	const tabs = sections.filter(isTab);
	const tab = tabs.find(({ part }) => part === chosen)?.tab;
	const view = tab !== undefined || chosen === "tree" ? chosen : "threads";
	const [first, ...others] = sections
		.filter(({ slot }) => slot === "header")
		.map(({ part, component: Section }) => <Section key={part} model={model} root={root} />);
	const { pending, tellers } = usePending(sections);
	useMarksForMenus();
	return (
		<nav aria-label={t("rail")} className={styles.rail} data-coding-rail={root}>
			<Stack align="stretch" className={styles.actions} data-coding-rail-actions="" direction="row">
				{first}
				<New model={model} />
				{others}
			</Stack>
			<Orders />
			{tellers}
			<Tabs.Root className={styles.views} onValueChange={(next: string) => setView(next)} value={view}>
				<Tabs.List aria-label={t("view")} className={styles.tabs}>
					<Tabs.Tab className={styles.tab} value="threads">
						{t("threads")}
					</Tabs.Tab>
					{tabs.map(({ part, tab: { title } }) => (
						<Tabs.Tab className={styles.tab} key={part} value={part}>
							{text(title)}
						</Tabs.Tab>
					))}
					<Tabs.Tab className={styles.tab} value="tree">
						{t("tree")}
					</Tabs.Tab>
					<Tabs.Indicator className={styles.indicator} />
				</Tabs.List>
				{/* Its rows take the focus, so the panel itself is no stop for Tab. */}
				<Tabs.Panel
					className={styles.browse}
					data-coding-browse=""
					render={<Stack align="stretch" gap="small" />}
					tabIndex={-1}
					value={view}
				>
					{view === "threads" ? (
						<Threads model={model} pending={pending} />
					) : tab !== undefined ? (
						<tab.component root={root} />
					) : (
						sections.map((section) =>
							section.slot === "body" && !isTab(section) ? (
								<Body key={section.part} model={model} section={section} />
							) : null,
						)
					)}
				</Tabs.Panel>
			</Tabs.Root>
			<SnoozeSheet />
		</nav>
	);
}

/** The sessions the sections' `waits` tell of, and those components, to mount. */
function usePending(sections: readonly CodingRailSection[]): {
	readonly pending: Pending;
	readonly tellers: ReactNode;
} {
	const [told, setTold] = useState<ReadonlyMap<string, Pending>>(new Map());
	const tell = useCallback(
		(part: string, sessions: Pending) => setTold((before) => new Map(before).set(part, sessions)),
		[],
	);
	const telling = sections.filter(hasWaits);
	const parts = telling.map(({ part }) => part).join(" ");
	const pending = useMemo(
		() => new Set(parts.split(" ").flatMap((part) => [...(told.get(part) ?? [])])),
		[told, parts],
	);
	return {
		pending,
		tellers: telling.map(({ part, waits }) => <Teller key={part} part={part} tell={tell} waits={waits} />),
	};
}

function Teller({
	part,
	tell,
	waits: Waits,
}: Pick<RailWaits, "part" | "waits"> & { readonly tell: (part: string, sessions: Pending) => void }) {
	const onChange = useCallback((sessions: Pending) => tell(part, sessions), [part, tell]);
	return <Waits onChange={onChange} />;
}

/** A body section as the built-in rail draws it. */
function Body({ section, model }: { readonly section: CodingRailSection; readonly model: RailModel }) {
	const text = useMessageText();
	const { part, title, component: Section } = section;
	return (
		<section className={styles.section} data-coding-section={part}>
			{title === undefined ? null : (
				<Heading className={styles.sectionTitle} level={3} size={6}>
					{text(title)}
				</Heading>
			)}
			<Section model={model} root={model.root} />
		</section>
	);
}

/**
 * "+ New": the start screen, at the project of the person's last session or else at the root; where neither makes
 * sessions, the add sheet, which its ⋯ opens anywhere.
 */
function New({ model }: { readonly model: RailModel }) {
	const { t } = useMessages(messages);
	const { root } = model;
	const links = useLinks();
	const answer = model.source.useFacts(root);
	const facts = answer.kind === "ready" ? answer.value : undefined;
	const last = useLastProject(root);
	const lastAnswer = model.source.useFacts(last);
	const lastFacts = lastAnswer.kind === "ready" ? lastAnswer.value : undefined;
	const [adding, setAdding] = useState(false);
	// The start screen has no public link: `~new/<place>` is the coding app's own address for it.
	const start = useCallback(
		(place: WorkspaceId) =>
			links.open({ kind: "workspace", workspace: root }, { kind: "piece", piece: ["~new", place] }),
		[links, root],
	);
	const instead = useMemo(
		() => new Map<KindName, (place: WorkspaceId) => void>([[SessionWorkspace.name, start]]),
		[start],
	);
	if (!model.offersAny(facts)) return null;
	const startsAt = lastFacts?.makes.includes(SessionWorkspace.name)
		? last
		: facts?.makes.includes(SessionWorkspace.name)
			? root
			: undefined;
	return (
		<Stack align="center" className={styles.new} direction="row">
			<Button
				className={styles.newButton}
				data-coding-new=""
				hierarchy="tertiary"
				iconStart={<AddIcon />}
				onClick={() => (startsAt === undefined ? setAdding(true) : start(startsAt))}
			>
				{t("new")}
			</Button>
			<Menu.Root>
				<Menu.Trigger render={<IconButton aria-label={t("newMore")} density="compact" hierarchy="tertiary" />}>
					<MoreHorizIcon />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={4}>
						<Menu.Popup>
							<Menu.Item closeOnClick icon={<AddIcon />} onClick={() => setAdding(true)}>
								{t("newAny")}
							</Menu.Item>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			{adding ? (
				<AddThing
					instead={instead}
					onAdded={() => setAdding(false)}
					onClose={() => setAdding(false)}
					opens
					workspace={root}
				/>
			) : null}
		</Stack>
	);
}
