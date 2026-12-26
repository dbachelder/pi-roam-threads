// The page's part: the coding app's rail replaced, the sessions' menu items, the agents' tools in Settings, the texts.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, Components, componentOf, InboxIcon } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, RailView } from "@earendil-works/pi-roam/v1/web/coding";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { ACTIONS } from "./actions.ts";
import { THREADS_SWITCHES, ThreadsToolsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { ThreadsRail } from "./rail.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(RailView, ThreadsRail, { replaces: true })]);
	self.contribute(CodingRailActions, ACTIONS);
	self.contribute(Translations, messages.translations);
	switchesPage(self, ThreadsToolsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: InboxIcon,
		switches: THREADS_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: { organize: { label: messages.message("toolOrganize") } },
	});
});
