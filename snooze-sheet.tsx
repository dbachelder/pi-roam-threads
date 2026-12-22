// "Snooze until": the choices for the session a row's menu asked about.
import { MyMarks } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	ErrorLine,
	RowList,
	RowSheet,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Asking, ask, useAsking } from "./asking.ts";
import { snooze } from "./filing.ts";
import { ClockIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { type Preset, presetsAt, untilOf, wakeLabel } from "./presets.ts";

export function SnoozeSheet() {
	const asking = useAsking();
	return asking === undefined ? null : <Choices asking={asking} key={asking.session} />;
}

const NO_READ = [] as const;

function Choices({ asking }: { readonly asking: Asking }) {
	const { t } = useMessages(messages);
	const [now] = useState(Date.now);
	const hold = useHeld(MyMarks, {}, NO_READ);
	const marks = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(marks);
	const choose = async (preset: Preset, close: () => void) => {
		if (marks === undefined) return;
		const from = untilOf(preset, now);
		const done = await action.run((ctx) =>
			snooze((args, each) => marks.plain.set(args, each), asking.session, asking.failed, from, ctx),
		);
		if (done.kind === "done") close();
	};
	return (
		<RowSheet
			data={{ "data-session-groups-snooze": asking.session }}
			Icon={ClockIcon}
			line={t("snoozeUntil")}
			onClose={() => ask(undefined)}
			title={asking.name}
		>
			{({ close }) => (
				<>
					<RowList>
						{presetsAt(now).map((preset) => {
							const at = wakeLabel(preset.until, now, document.documentElement.lang || navigator.language);
							return (
								<ActionRow
									disabled={marks === undefined || action.pending}
									key={preset.id}
									label={at === undefined ? t(preset.id) : `${t(preset.id)} · ${at}`}
									onChoose={() => void choose(preset, close)}
									plain
								/>
							);
						})}
					</RowList>
					<ErrorLine text={action.error ?? (hold.kind === "failed" ? hold.error : undefined)} />
				</>
			)}
		</RowSheet>
	);
}
