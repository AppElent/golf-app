import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, Switch } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { useToast } from "../../../ui/toast";
import {
	deleteTrace,
	listTraces,
	type RecordedTrace,
	setTraceRecording,
	shareTrace,
	useTraceRecording,
} from "./trace-recorder";

/**
 * The course simulator's recorder switch and its recordings (APP-2070). iOS
 * only: Android is out of scope, and its share sheet takes no file.
 */
export function TraceRecorderSection() {
	if (Platform.OS !== "ios") return null;
	return <TraceRecorder />;
}

function TraceRecorder() {
	const { t } = useI18n();
	const toast = useToast();
	const on = useTraceRecording();
	const [traces, setTraces] = useState<RecordedTrace[]>([]);
	const refresh = useCallback(() => setTraces(listTraces()), []);
	// A round played since the screen last showed added a file.
	useFocusEffect(refresh);

	return (
		<>
			<InsetList
				header={t.simulator.traceHeader}
				footer={t.simulator.traceHint}
			>
				<InsetRow
					leading={{ symbol: "record.circle" }}
					title={t.simulator.traceRecord}
					trailing={
						<Switch
							value={on}
							onValueChange={setTraceRecording}
							accessibilityLabel={t.simulator.traceRecord}
						/>
					}
				/>
			</InsetList>
			<InsetList header={t.simulator.traceRecordings}>
				{traces.length === 0 ? (
					<InsetRow title={t.simulator.traceNone} />
				) : (
					traces.map((trace) => (
						<InsetRow
							key={trace.uri}
							leading={{ symbol: "square.and.arrow.up" }}
							title={trace.name}
							secondary={
								trace.size === null
									? undefined
									: fmt(t.simulator.traceSize, {
											kb: Math.max(1, Math.round(trace.size / 1024)),
										})
							}
							accessibilityHint={t.simulator.traceShare}
							onPress={() =>
								shareTrace(trace).catch(() =>
									toast.error(t.simulator.traceShareError),
								)
							}
							actions={[
								{
									key: "share",
									label: t.simulator.traceShare,
									systemImage: "square.and.arrow.up",
									onPress: () =>
										void shareTrace(trace).catch(() =>
											toast.error(t.simulator.traceShareError),
										),
									swipe: false,
								},
								{
									key: "delete",
									label: t.simulator.traceDelete,
									systemImage: "trash",
									destructive: true,
									onPress: () =>
										showAlert(t.simulator.traceDeleteTitle, trace.name, [
											{ text: t.simulator.traceDeleteCancel, style: "cancel" },
											{
												text: t.simulator.traceDelete,
												style: "destructive",
												onPress: () => {
													deleteTrace(trace);
													refresh();
												},
											},
										]),
								},
							]}
						/>
					))
				)}
			</InsetList>
		</>
	);
}
