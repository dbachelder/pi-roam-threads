// What people asked their agents to do with a session, on the server, until a page of theirs has done it: the marks are
// a person's own, which only their page may write.
import {
	allow,
	and,
	constant,
	deny,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	str,
} from "@earendil-works/pi-roam/v1";
import { AgentOrders, MyOrders, Order, OrderAction, OrderPart } from "./contract.ts";
import { threadsPlugin } from "./plugin.ts";

/** Every open order. It checks no caller: `AgentOrders` and `MyOrders` do. */
export const OrderStore = threadsPlugin.local("order-store", {
	version: 1,
	params: {},
	members: {
		orders: queries(Order, { ofPerson: obj({ person: PersonId }) }),
		ask: method(obj({ person: PersonId, session: SessionId, action: OrderAction, until: EpochMs })),
		done: method(obj({ person: PersonId, session: SessionId, part: OrderPart, at: EpochMs })),
		forget: method(obj({ session: SessionId })),
	},
});

const Orders = threadsPlugin.table("orders", {
	version: 1,
	columns: {
		person: PersonId,
		session: SessionId,
		part: str<OrderPart>(),
		action: str<OrderAction>(),
		until: EpochMs,
		at: EpochMs,
	},
	key: ["person", "session", "part"],
	indexes: { by_time: ["person", "at"] },
});

export function serveOrders(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(OrderStore, (_params, self) => {
		const orders = self.table(Orders);
		const ofPerson = ({ person }: { person: PersonId }) =>
			query(Orders)
				.where((c) => eq(c.person, person))
				.orderBy((c) => c.at);
		return {
			orders: self.queries(orders, { map: ({ person: _person, ...order }) => order }, { ofPerson }),
			ask: ({ person, session, action, until }, ctx) =>
				self.tx(async (tx) => {
					const part = action === "pin" || action === "unpin" ? "pin" : "filing";
					tx.put(orders, { person, session, part, action, until, at: epochNow() });
					return null;
				}, ctx),
			// Only the one that was carried out: a newer one may have taken its place.
			done: ({ person, session, part, at }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(orders, (c) =>
						and(eq(c.person, person), eq(c.session, session), eq(c.part, part), eq(c.at, at)),
					);
					return null;
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(orders, (c) => eq(c.session, session));
					return null;
				}, ctx),
		};
	});
	host.serve(
		AgentOrders,
		(_params, _principal, { session }, self) => {
			const store = self.get(OrderStore, {});
			return {
				ask: async (order, ctx) => {
					await store.ask({ ...order, session }, ctx);
					return null;
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "worker"
						? allow({ session: principal.session })
						: deny("threads: a session's agents only"),
				),
		},
	);
	host.serve(
		MyOrders,
		(_params, _principal, { person }, self) => {
			const store = self.get(OrderStore, {});
			return {
				orders: self.list("orders", [[store.orders.ofPerson, { person }]]).value,
				done: async (order, ctx) => {
					await store.done({ ...order, person }, ctx);
					return null;
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({ person: principal.person }) : deny("threads: people only")),
		},
	);
}
