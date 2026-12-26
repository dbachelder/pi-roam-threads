// Carries out what the person asked their agents to do with a session (`organize.ts`): mounted by the rail, showing
// nothing. With no page open an order waits on the server for the next one.
import { MyMarks } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { MyOrders } from "./contract.ts";
import { carryOut } from "./filing.ts";

const READ = ["orders"] as const;
const NO_READ = [] as const;

export function Orders() {
	const mine = useHeld(MyOrders, {}, READ);
	const orders = mine.kind === "ready" ? mine.held : undefined;
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(marks);
	/** The orders this page took up: a refused write isn't repeated. */
	const taken = useRef(new Set<string>());
	const rows = orders?.data.orders.rows;
	useEffect(() => {
		if (orders === undefined || marks === undefined || rows === undefined) return;
		const due = rows.filter(({ session, part, at }) => {
			const key = `${session} ${part} ${at}`;
			return !taken.current.has(key) && taken.current.add(key);
		});
		if (due.length === 0) return;
		void overlap(async (ctx) => {
			// One after another: a settle also unpins, so their order counts.
			for (const order of due) {
				await carryOut((args, each) => marks.plain.set(args, each), order, ctx);
				await orders.plain.done({ session: order.session, part: order.part, at: order.at }, ctx);
			}
		});
	}, [orders, marks, rows, overlap]);
	return null;
}
