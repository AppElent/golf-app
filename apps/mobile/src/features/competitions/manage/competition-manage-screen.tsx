import { formatCode, scoreLink } from "@fairway/core/competition";
import { FAIRWAY_WEB_URL } from "@fairway/core/web-app";
import { useMutation } from "convex/react";
import { Stack, usePreventRemove, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { fmt, plural, useI18n } from "../../../i18n";
import { share } from "../../../monitoring/native-presentation";
import { metrics, spacing } from "../../../theme";
import { GhostButton, PrimaryButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { EmptyState } from "../../../ui/empty-state";
import {
	FormSection,
	FormSwitchRow,
	GroupedSurface,
	TextAction,
} from "../../../ui/form";
import { QrCode } from "../../../ui/qr-code";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { openInBrowser } from "../../profile/open-in-browser";
import { competitionErrorText } from "../competition-error";
import { boardLink, flightThru, playerNames } from "./competition-manage-model";
import { FlightCorrection } from "./flight-correction";

const QR_SIZE = 220;

/** Share, run and correct one competition (APP-1731). */
export function CompetitionManageScreen({
	competitionId,
}: {
	competitionId: Id<"competitions">;
}) {
	const { t, locale } = useI18n();
	const c = t.competitions;
	const router = useRouter();
	const toast = useToast();
	const confirm = useConfirm();
	const competition = useQuery(api.competitions.get, { competitionId });
	const setSignup = useMutation(api.competitions.setSignup);
	const setFinished = useMutation(api.competitions.setFinished);
	const remove = useMutation(api.competitions.remove);
	const removeFlight = useMutation(api.competitions.removeFlight);
	const flightKey = useMutation(api.competitions.flightKey);
	const [correcting, setCorrecting] = useState<string | null>(null);
	// Each opening of an editor is its own session: a late save closes only
	// the editor that sent it, not one opened since for the same flight.
	const [session, setSession] = useState(0);
	const currentSession = useRef(0);
	const correctionDirty = useRef(false);
	// Saves still on their way, also from an editor that has since closed.
	const correctionSaves = useRef(0);
	const [savingShown, setSavingShown] = useState(false);
	const setCorrectionSaving = useCallback((saving: boolean) => {
		correctionSaves.current += saving ? 1 : -1;
		setSavingShown(correctionSaves.current > 0);
	}, []);
	// A ref for the handlers that await, state for the leave guard.
	const [correctionDirtyShown, setCorrectionDirtyShown] = useState(false);
	const setCorrectionDirty = useCallback((dirty: boolean) => {
		correctionDirty.current = dirty;
		setCorrectionDirtyShown(dirty);
	}, []);
	// Another editor, or none: it reports its own state.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on change
	useEffect(() => {
		setCorrectionDirty(false);
	}, [correcting, setCorrectionDirty]);
	// Back or swipe-back over unsaved corrections asks first, and so does
	// one over a save on its way: if it fails, its retry is on this screen.
	const [leaving, setLeaving] = useState(false);
	usePreventRemove(
		((correcting !== null && correctionDirtyShown) || savingShown) && !leaving,
		async ({ repeat }) => {
			const saving = correctionSaves.current > 0;
			const ok = await confirm({
				title: saving ? c.leaveSavingTitle : c.discardTitle,
				message: saving ? c.leaveSavingMessage : c.discardMessage,
				confirmLabel: c.discard,
				destructive: true,
			});
			if (!ok) return;
			setLeaving(true);
			repeat();
		},
	);

	const run = async (action: () => Promise<unknown>) => {
		try {
			await action();
		} catch (e) {
			toast.error(competitionErrorText(c.errors, e, c.actionError));
		}
	};

	if (competition === undefined) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<SkeletonList rows={4} />
			</ScrollView>
		);
	}
	if (competition === null) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<EmptyState body={c.errors.notFound} />
			</ScrollView>
		);
	}

	const link = boardLink(competition.code);
	const code = formatCode(competition.code);

	async function sendLink(flightId: Id<"competitionFlights">, number: number) {
		await run(async () => {
			const key = await flightKey({ flightId });
			if (!competition) return;
			await share({
				message: fmt(c.sendLinkMessage, {
					number,
					name: competition.name,
					link: scoreLink(FAIRWAY_WEB_URL, competition.code, key),
				}),
			}).catch(() => {});
		});
	}

	// Closing an editor with unsaved corrections, or opening another flight's,
	// asks first: its edits live only in the editor.
	async function toggleCorrecting(flightId: string) {
		if (!(await discardCorrection())) return;
		currentSession.current += 1;
		setSession(currentSession.current);
		setCorrecting((id) => (id === flightId ? null : flightId));
	}

	/** Asks before discarding an open editor's unsaved corrections. */
	async function discardCorrection(): Promise<boolean> {
		// A save on its way may still fail, and its retry lives in the editor.
		if (correctionSaves.current > 0)
			return confirm({
				title: c.closeSavingTitle,
				message: c.leaveSavingMessage,
				confirmLabel: c.discard,
				destructive: true,
			});
		if (correcting === null || !correctionDirty.current) return true;
		return confirm({
			title: c.discardTitle,
			message: c.discardMessage,
			confirmLabel: c.discard,
			destructive: true,
		});
	}

	async function onFinish() {
		if (!competition) return;
		// Finishing closes the editor: not while it saves, and not over
		// unsaved corrections without asking.
		if (!competition.finished && correctionSaves.current > 0) return;
		if (!competition.finished && !(await discardCorrection())) return;
		await run(() =>
			setFinished({ competitionId, finished: !competition.finished }),
		);
	}

	async function onRemoveFlight(
		flightId: Id<"competitionFlights">,
		number: number,
	) {
		const ok = await confirm({
			title: fmt(c.removeFlightTitle, { number }),
			message: c.removeFlightMessage,
			confirmLabel: c.removeFlight,
			destructive: true,
		});
		if (ok) await run(() => removeFlight({ flightId }));
	}

	async function onRemove() {
		if (!competition) return;
		const ok = await confirm({
			title: fmt(c.removeTitle, { name: competition.name }),
			message: c.removeMessage,
			confirmLabel: c.remove,
			destructive: true,
		});
		if (!ok) return;
		// Deleting leaves nothing to keep: lift the leave guard first, so it is
		// down by the time the screen goes back.
		setLeaving(true);
		await run(async () => {
			try {
				await remove({ competitionId });
			} catch (e) {
				setLeaving(false);
				throw e;
			}
			router.back();
		});
	}

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			<Stack.Screen options={{ title: competition.name }} />
			<GroupedSurface style={styles.share}>
				<AppText variant="label">{c.code}</AppText>
				<AppText
					variant="display"
					selectable
					accessibilityLabel={fmt(c.codeSpoken, {
						code: competition.code.split("").join(" "),
					})}
				>
					{code}
				</AppText>
				<QrCode
					value={link}
					size={QR_SIZE}
					accessibilityLabel={fmt(c.qrLabel, { name: competition.name })}
				/>
				<AppText variant="caption" selectable>
					{link}
				</AppText>
				<View style={styles.buttons}>
					<PrimaryButton
						label={c.share}
						onPress={() => {
							void share({
								message: fmt(c.shareMessage, {
									name: competition.name,
									link,
								}),
							}).catch(() => {});
						}}
					/>
					<GhostButton
						label={c.openBoard}
						onPress={() => {
							void openInBrowser(link, {
								title: c.openBoard,
								message: t.profile.browserFailed,
							});
						}}
					/>
				</View>
			</GroupedSurface>

			<FormSection footer={c.signupHint}>
				<FormSwitchRow
					label={c.signupOpen}
					value={competition.signupOpen}
					disabled={competition.finished}
					onValueChange={(open) =>
						void run(() => setSignup({ competitionId, open }))
					}
				/>
			</FormSection>

			<View style={styles.flights}>
				<AppText variant="label">{c.flights}</AppText>
				{competition.flights.length === 0 ? (
					<AppText variant="footnote">{c.noFlights}</AppText>
				) : null}
				{competition.flights.map((flight) => (
					<GroupedSurface key={flight._id} style={styles.flight}>
						<AppText variant="heading">
							{fmt(c.flightTitle, { number: flight.number })}
						</AppText>
						<AppText variant="body">{playerNames(flight)}</AppText>
						<AppText variant="footnote">
							{plural(locale, flightThru(flight), c.thru)}
						</AppText>
						<View style={styles.actions}>
							<TextAction
								label={c.sendLink}
								onPress={() => void sendLink(flight._id, flight.number)}
							/>
							{competition.finished ? null : (
								<TextAction
									label={c.correct}
									onPress={() => void toggleCorrecting(flight._id)}
								/>
							)}
							<TextAction
								label={c.removeFlight}
								destructive
								onPress={() => void onRemoveFlight(flight._id, flight.number)}
							/>
						</View>
						{correcting === flight._id && !competition.finished ? (
							<FlightCorrection
								competitionId={competitionId}
								flight={flight}
								onDirtyChange={setCorrectionDirty}
								onBusyChange={setCorrectionSaving}
								holes={competition.holes}
								// Only if this editor is still the one open: a late save
								// must not close another flight's, or a reopened one.
								onDone={() => {
									if (currentSession.current === session) setCorrecting(null);
								}}
							/>
						) : null}
					</GroupedSurface>
				))}
			</View>

			<FormSection footer={competition.finished ? undefined : c.finishHint}>
				<TextAction
					label={competition.finished ? c.reopen : c.finish}
					onPress={() => void onFinish()}
				/>
				<TextAction
					label={c.remove}
					destructive
					onPress={() => void onRemove()}
				/>
			</FormSection>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingTop: spacing.sm,
		paddingBottom: spacing.xxl,
		gap: spacing.lg,
	},
	share: { alignItems: "center", gap: spacing.sm },
	buttons: { alignSelf: "stretch", gap: spacing.sm, paddingTop: spacing.sm },
	flights: { gap: spacing.sm },
	flight: { gap: spacing.xs },
	actions: { gap: spacing.xs, paddingTop: spacing.xs },
});
