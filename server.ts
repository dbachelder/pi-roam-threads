// The server's part: the marks may be set, the Selections asked for, and the sessions' pull requests and finished waits
// kept, as are what people asked their agents to do with a session (`orders-server.ts`). The groups themselves are the page's.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { MARKS, SELECTIONS, THREADS_SWITCHES, ThreadsToolsKind } from "./contract.ts";
import { OrderStore, serveOrders } from "./orders-server.ts";
import { threadsPlugin } from "./plugin.ts";
import { PullStore, servePulls } from "./pulls-server.ts";
import { serveWaits, WaitStore } from "./waits-server.ts";

/** The agents' tools' switches, a value per thing. */
const ThreadsSwitches = threadsPlugin.thingValue(ThreadsToolsKind, "switches", switchesValue(THREADS_SWITCHES));

export default defineFacet((host, self) => {
	serveMarks(host, MARKS);
	serveSelections(host, SELECTIONS);
	servePulls(host);
	serveWaits(host);
	serveOrders(host);
	serveToolSwitches(host, ThreadsToolsKind, THREADS_SWITCHES, ThreadsSwitches);
	self.contribute(SessionRemoved, async (session, ctx) => {
		await (await ctx.get(PullStore, {})).forget({ session }, ctx);
		await (await ctx.get(WaitStore, {})).forget({ session }, ctx);
		await (await ctx.get(OrderStore, {})).forget({ session }, ctx);
	});
});
