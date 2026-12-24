import type { CompetitionHole, HoleResult } from "@fairway/core/competition";
import { MAX_STROKES } from "@fairway/core/competition";
import { holeLabel } from "@fairway/core/format";
import { useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { PrimaryButton } from "../../../ui/button";
import { ChoiceChip } from "../../../ui/choice-tile";
import { StepperField } from "../../../ui/form";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { competitionErrorText } from "../competition-error";
import { correctionDraft } from "./competition-manage-model";

interface Flight {
	_id: Id<"competitionFlights">;
	players: ReadonlyArray<{ name: string; results: ReadonlyArray<HoleResult> }>;
}

interface HoleEdit {
	draft: HoleResult[];
	touched: ReadonlySet<number>;
}

/** The organiser sets one hole of a flight: strokes, picked up or not played. */
export function FlightCorrection({
	competitionId,
	flight,
	holes,
	onDone,
	onDirtyChange,
	onBusyChange,
}: {
	competitionId: Id<"competitions">;
	flight: Flight;
	holes: ReadonlyArray<CompetitionHole>;
	onDone: () => void;
	/** Whether there are unsaved corrections, so closing can ask first. */
	onDirtyChange?: (dirty: boolean) => void;
	/** Whether a save is on its way, so finishing can wait for it. */
	onBusyChange?: (busy: boolean) => void;
}) {
	const { t } = useI18n();
	const c = t.competitions;
	const toast = useToast();
	const correct = useMutation(api.competitions.correctHole);
	const [holeIndex, setHoleIndex] = useState(0);
	const [draft, setDraft] = useState<HoleResult[]>(() =>
		correctionDraft(flight, 0),
	);
	// Players the organiser changed on this hole. Only they are sent, and
	// Convex applies them to the flight as it is then, so a score the flight
	// saved meanwhile stays for the others.
	const [touched, setTouched] = useState<ReadonlySet<number>>(() => new Set());
	// Edits on other holes, kept while the organiser moves between holes and
	// saved together with this one.
	const [stashed, setStashed] = useState<ReadonlyMap<number, HoleEdit>>(
		() => new Map(),
	);
	const [busy, setBusy] = useState(false);
	const hole = holes[holeIndex];
	// Not while saving: those edits are on their way.
	const dirty = !busy && (touched.size > 0 || stashed.size > 0);
	useEffect(() => {
		onDirtyChange?.(dirty);
	}, [dirty, onDirtyChange]);
	useEffect(() => {
		onBusyChange?.(busy);
	}, [busy, onBusyChange]);
	// A save closes this editor before its busy flag drops: say so on the way out.
	useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
	// A hole opens on the live flight, never a cached copy.
	const live = useLiveQuery(api.competitions.get, { competitionId });
	const latest = live?.flights.find((f) => f._id === flight._id);

	// While a save is on its way the form is locked: an edit made then would
	// be dropped when the save closes the editor.
	const pickHole = (index: number) => {
		if (busy || index === holeIndex) return;
		const next = new Map(stashed);
		if (touched.size > 0) next.set(holeIndex, { draft, touched });
		const kept = next.get(index);
		next.delete(index);
		setStashed(next);
		setHoleIndex(index);
		setDraft(kept?.draft ?? correctionDraft(latest ?? flight, index));
		setTouched(kept?.touched ?? new Set());
	};
	const set = (player: number, result: HoleResult) => {
		if (busy) return;
		setDraft((d) => d.map((r, i) => (i === player ? result : r)));
		setTouched((s) => new Set(s).add(player));
	};

	async function save() {
		setBusy(true);
		const edits = new Map(stashed);
		if (touched.size > 0) edits.set(holeIndex, { draft, touched });
		const left = new Map(stashed);
		try {
			for (const [index, edit] of edits) {
				const changes = [...edit.touched].map((player) => ({
					player,
					result: edit.draft[player],
				}));
				await correct({ flightId: flight._id, holeIndex: index, changes });
				left.delete(index);
			}
			toast.success(c.saved);
			onDone();
		} catch (e) {
			// Holes already saved are done; the rest stay for another try.
			setStashed(left);
			toast.error(competitionErrorText(c.errors, e, c.actionError));
		} finally {
			setBusy(false);
		}
	}

	return (
		<View style={styles.root} accessibilityState={{ busy }}>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				accessibilityRole="radiogroup"
				contentContainerStyle={styles.chips}
			>
				{holes.map((h, i) => (
					<ChoiceChip
						key={`${h.ref}-${String(i)}`}
						label={holeLabel(h.ref)}
						accessibilityLabel={fmt(c.hole, { number: holeLabel(h.ref) })}
						selected={i === holeIndex}
						onPress={() => pickHole(i)}
					/>
				))}
			</ScrollView>
			<AppText variant="label">
				{fmt(c.hole, { number: holeLabel(hole.ref) })} ·{" "}
				{fmt(c.parSi, { par: hole.par, si: hole.strokeIndex })}
			</AppText>
			{flight.players.map((player, i) => {
				const result = draft[i];
				return (
					<View key={`${player.name}-${String(i)}`} style={styles.player}>
						<AppText variant="body">{player.name}</AppText>
						<StepperField
							label={fmt(c.strokes, { name: player.name })}
							value={typeof result === "number" ? result : null}
							min={1}
							startAt={hole.par}
							onChange={(n) => set(i, Math.min(MAX_STROKES, n))}
						/>
						<View style={styles.toggles}>
							<ChoiceChip
								label={c.pickedUp}
								selected={result === "nr"}
								onPress={() => set(i, result === "nr" ? null : "nr")}
							/>
							<ChoiceChip
								label={c.clear}
								selected={result === null}
								onPress={() => set(i, null)}
							/>
						</View>
					</View>
				);
			})}
			<PrimaryButton
				label={c.saveHole}
				loading={busy || !latest}
				disabled={touched.size === 0 && stashed.size === 0}
				onPress={() => void save()}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { gap: spacing.md, paddingTop: spacing.sm },
	chips: { gap: spacing.sm },
	player: { gap: spacing.xs },
	toggles: { flexDirection: "row", gap: spacing.sm },
});
