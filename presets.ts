// The snooze choices: T3 Code's defaults, in the device's local time.

export type Preset = {
	readonly id: "hour" | "threeHours" | "evening" | "tomorrow" | "monday" | "indefinite";
	readonly until: number;
};

/** Far enough away that only the person wakes it (T3 Code's own value). */
export const INDEFINITE = Date.UTC(9999, 11, 31, 23, 59, 59);

const HOUR = 60 * 60 * 1000;

/** The choices at `now`, without a time that has passed or one an earlier choice already gives. */
export function presetsAt(now: number): readonly Preset[] {
	const today = new Date(now);
	const at = (days: number, hour: number) =>
		new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hour).getTime();
	const all: readonly Preset[] = [
		{ id: "hour", until: now + HOUR },
		{ id: "threeHours", until: now + 3 * HOUR },
		{ id: "evening", until: at(0, 18) },
		{ id: "tomorrow", until: at(1, 9) },
		// The next Monday after today: a week away on a Monday.
		{ id: "monday", until: at((8 - today.getDay()) % 7 || 7, 9) },
		{ id: "indefinite", until: INDEFINITE },
	];
	return all.filter(({ until }, index) => until > now && all.findIndex((each) => each.until === until) === index);
}

/** When `preset`, offered at `shown`, ends if chosen now: "In 1 hour" counts from the press. */
export function untilOf({ id, until }: Preset, shown: number): number {
	return id === "hour" || id === "threeHours" ? until + Date.now() - shown : until;
}

/** `until` as the person reads it: the time alone today, else with its day; nothing for an indefinite snooze. */
export function wakeLabel(until: number, now: number, language: string): string | undefined {
	if (until >= INDEFINITE) return undefined;
	const date = new Date(until);
	const time = { hour: "numeric", minute: "2-digit" } as const;
	if (date.toDateString() === new Date(now).toDateString()) return date.toLocaleTimeString(language, time);
	const soon = until - now < 6 * 24 * HOUR;
	const day = soon ? ({ weekday: "short" } as const) : ({ month: "short", day: "numeric" } as const);
	return date.toLocaleString(language, { ...day, ...time });
}
