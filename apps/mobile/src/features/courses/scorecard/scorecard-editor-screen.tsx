import { isConvexError } from "@fairway/core/convex-failures";
import {
	isScorecardCourse,
	type ScorecardIssue,
	type TeeMarker,
	teeColor,
} from "@fairway/core/scorecard";
import {
	addTee,
	checkDraft,
	draftFromCourse,
	firstMissingHole,
	freeMarkers,
	type HoleDraft,
	issueCount,
	removeTee,
	type ScorecardDraft,
	sameDraft,
	type TeeDraft,
	teeLengthCount,
} from "@fairway/core/scorecard-draft";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Stack, usePreventRemove, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	ScrollView,
	StyleSheet,
	View,
} from "react-native";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { fmt, plural, useI18n } from "../../../i18n";
import { showActionSheet } from "../../../monitoring/native-presentation";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { useConfirm } from "../../../ui/confirm-dialog";
import { EmptyState } from "../../../ui/empty-state";
import {
	FormInlineTextRow,
	FormScreen,
	FormSection,
	FormSwitchRow,
} from "../../../ui/form";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { HoleSheet } from "./hole-sheet";
import {
	forgetCreatesOf,
	trackSave,
	useEarlierSave,
	useLateAnswer,
} from "./pending-writes";
import {
	holeIssue,
	holeSubtitle,
	issuesByField,
	teeName,
	teeSubtitle,
} from "./scorecard-model";
import { TeeDot } from "./scorecard-sheet";
import { TeeSheet } from "./tee-sheet";

/** Convex holds a save until it reconnects; past this the card says it waits. */
const SLOW_MS = 20_000;

type Detail = NonNullable<FunctionReturnType<typeof api.courses.get>>;

/**
 * A scorecard course's card on the phone (APP-2330, boards b0–c6, d1, d2):
 * tees, holes and details in one draft with one Save. The tee and hole sheets
 * write into the draft; only Save writes to the server, and only Cancel or
 * Back can throw changes away, after asking.
 */
export function ScorecardEditorScreen({
	courseId,
	resume = false,
	simulate = false,
}: {
	courseId: Id<"courses">;
	/** Opened from a simulated round's setup: Start a round stays simulated. */
	simulate?: boolean;
	/** From "Complete the card": open the first hole still missing par or SI. */
	resume?: boolean;
}) {
	const { t } = useI18n();
	const router = useRouter();
	const detail = useLiveQuery(api.courses.get, { courseId });
	// A save sent by a card left before it answered: start from it, not before.
	const earlier = useEarlierSave(courseId);
	// The first answer seeds the draft; later ones (our own save) don't reset it.
	const [seed, setSeed] = useState<Detail | null>(null);
	if (detail && !seed && earlier.state === "settled") setSeed(detail);
	// Its create has done its work: the new-course form no longer offers it.
	useEffect(() => forgetCreatesOf(courseId), [courseId]);

	if ((detail === undefined && !seed) || earlier.state === "waiting") {
		return (
			<FormScreen>
				<Stack.Screen options={{ title: t.courses.cardTitle }} />
				<SkeletonList rows={6} />
			</FormScreen>
		);
	}
	const current = detail === undefined ? seed : detail;
	if (
		!current ||
		current.course.retired ||
		!isScorecardCourse(current.course) ||
		!seed
	) {
		return (
			<>
				<NavHeader
					title={t.courses.cardTitle}
					right={{ label: t.common.done, onPress: () => router.back() }}
				/>
				<FormScreen>
					<EmptyState body={t.courses.cardGone} />
				</FormScreen>
			</>
		);
	}
	return (
		<ScorecardEditor
			courseId={courseId}
			seed={seed}
			earlierDraft={earlier.draft}
			suggested={current.suggested ?? false}
			resume={resume}
			simulate={simulate}
		/>
	);
}

type Sheet =
	{ kind: "hole"; number: number } | { kind: "tee"; marker: TeeMarker };

function ScorecardEditor({
	courseId,
	seed,
	earlierDraft,
	suggested,
	resume,
	simulate,
}: {
	courseId: Id<"courses">;
	seed: Detail;
	/** What a save sent from an earlier card wrote; newer than the seed may be. */
	earlierDraft?: ScorecardDraft;
	suggested: boolean;
	resume: boolean;
	simulate: boolean;
}) {
	const { t, locale, numbers } = useI18n();
	const copy = t.courses;
	const router = useRouter();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const confirm = useConfirm();
	const toast = useToast();
	const saveScorecard = useMutation(api.courses.saveScorecard);

	const initial = useMemo(
		() => earlierDraft ?? draftFromCourse(seed),
		[earlierDraft, seed],
	);
	const [saved, setSaved] = useState(initial);
	const [draft, setDraft] = useState(initial);
	const [saving, setSaving] = useState(false);
	const savingNow = useRef(false);
	const [saveFailed, setSaveFailed] = useState(false);
	// A save whose answer is late: still locked, and said so.
	const [slow, setSlow] = useState(false);
	// Left while a save was out: its late answer changes nothing here.
	const gone = useRef(false);
	const late = useLateAnswer();
	useEffect(
		() => () => {
			gone.current = true;
		},
		[],
	);
	// Rules the server refused that the phone missed, until the next edit.
	const [serverIssues, setServerIssues] = useState<ScorecardIssue[]>([]);
	const [sheet, setSheet] = useState<Sheet | null>(() => {
		const missing = resume ? firstMissingHole(initial) : null;
		return missing === null ? null : { kind: "hole", number: missing };
	});
	const [ready, setReady] = useState(false);
	const [exit, setExit] = useState<"back" | "discard" | null>(null);
	const [picking, setPicking] = useState(false);

	const check = checkDraft(draft);
	const issues = [...check.issues, ...serverIssues];
	const byField = issuesByField(copy, locale, issues);
	const problems = issueCount(issues);
	const dirty = !sameDraft(draft, saved);

	usePreventRemove((dirty || saving) && exit === null, async ({ repeat }) => {
		if (savingNow.current) {
			// An answer while this is open waits for it; Leave drops that answer.
			const leave = await late.ask(
				confirm({
					title: copy.cardSavePendingTitle,
					message: copy.cardSavePendingMessage,
					confirmLabel: copy.cardLeave,
					cancelLabel: copy.cardWait,
				}),
				(answer) => answer,
			);
			if (!leave) return;
			gone.current = true;
			setExit("discard");
			repeat();
			return;
		}
		const discard = await confirm({
			title: copy.cardDiscardTitle,
			message: copy.cardDiscardMessage,
			confirmLabel: copy.cardDiscard,
			cancelLabel: copy.cardKeepEditing,
			destructive: true,
		});
		if (!discard) return;
		setExit("discard");
		repeat();
	});
	// Leave once the saved draft has rendered, so the guard is down.
	useEffect(() => {
		if (exit === "back" && !dirty) router.back();
	}, [exit, dirty, router]);

	const update = (change: (d: ScorecardDraft) => ScorecardDraft) => {
		if (savingNow.current) return;
		setServerIssues([]);
		setSaveFailed(false);
		setDraft((d) => change(d));
	};
	const setHole = (number: number, change: (h: HoleDraft) => HoleDraft) =>
		update((d) => ({
			...d,
			holes: d.holes.map((h) => (h.number === number ? change(h) : h)),
		}));
	const setTee = (marker: TeeMarker, change: Partial<TeeDraft>) =>
		update((d) => ({
			...d,
			tees: d.tees.map((x) => (x.marker === marker ? { ...x, ...change } : x)),
		}));

	/**
	 * Convex resends a mutation until it reconnects and answers it once, so the
	 * card stays read-only until that answer: a late save is never mistaken for
	 * a failed one, and the draft never drifts from what may already be saved.
	 */
	const save = () => {
		if (savingNow.current || !dirty || problems > 0) return;
		savingNow.current = true;
		setSaving(true);
		setSaveFailed(false);
		const sent = draft;
		const timer = setTimeout(() => setSlow(true), SLOW_MS);
		const pending = saveScorecard({ courseId, ...check.card });
		// A card opened again while this is out starts from it (APP-2335).
		trackSave(courseId, sent, pending);
		pending
			.then(
				() => {
					if (gone.current) return;
					setSaved(sent);
					// Leaving the card waits until it is on screen and asks nothing.
					late.run(() => {
						if (gone.current) return;
						haptics.saveConfirmed();
						if (check.progress.complete) setReady(true);
						else {
							toast.success(copy.cardSavedIncomplete);
							setExit("back");
						}
					});
				},
				(error: unknown) => {
					if (gone.current) return;
					const refused =
						isConvexError(error) &&
						(error.data as { code?: string } | undefined)?.code ===
							"invalidScorecard";
					// Either way Convex answered: nothing was saved.
					if (refused) {
						setServerIssues(
							(
								(error.data as { issues?: ScorecardIssue[] }).issues ?? []
							).slice(),
						);
					} else setSaveFailed(true);
				},
			)
			.finally(() => {
				clearTimeout(timer);
				savingNow.current = false;
				setSaving(false);
				setSlow(false);
			});
	};

	const removeTeeAsked = async (marker: TeeMarker) => {
		const count = teeLengthCount(draft, marker);
		if (count > 0) {
			const ok = await confirm({
				title: fmt(copy.cardRemoveTeeTitle, { tee: teeName(marker, locale) }),
				message: plural(locale, count, copy.cardRemoveTeeMessage),
				confirmLabel: copy.cardRemove,
				cancelLabel: t.common.cancel,
				destructive: true,
			});
			if (!ok) return;
		}
		setSheet(null);
		update((d) => removeTee(d, marker));
	};

	const free = freeMarkers(draft);
	const pickTee = (marker: TeeMarker) => {
		setPicking(false);
		update((d) => addTee(d, marker));
		setSheet({ kind: "tee", marker });
	};
	const addTeeAsked = () => {
		if (saving) return;
		if (Platform.OS === "ios") {
			const names = free.map((m) => teeName(m, locale));
			showActionSheet(
				{
					title: copy.cardTeeColour,
					options: [...names, t.common.cancel],
					cancelButtonIndex: names.length,
				},
				(i) => i < free.length && pickTee(free[i]),
			);
		} else setPicking((p) => !p);
	};

	const headerOptions = useMemo(
		() => ({
			headerLargeTitle: false,
			headerStyle: { backgroundColor: colors.bg },
			headerTransparent: false,
			headerShadowVisible: false,
		}),
		[colors.bg],
	);

	if (ready) {
		return (
			<>
				<NavHeader
					title=""
					right={{ label: t.common.done, onPress: () => router.back() }}
				/>
				<Stack.Screen options={headerOptions} />
				<ScrollView
					contentInsetAdjustmentBehavior="automatic"
					contentContainerStyle={styles.ready}
				>
					<View style={styles.check}>
						<SymbolView
							name={{ ios: "checkmark", android: "check" }}
							size={28}
							weight="semibold"
							tintColor={colors.accent}
						/>
					</View>
					<AppText variant="title" accessibilityRole="header">
						{copy.cardReady}
					</AppText>
					<AppText variant="secondary" style={styles.center}>
						{fmt(copy.cardReadyBody, { course: saved.name })}
					</AppText>
					<View style={styles.readyList}>
						<InsetList>
							<InsetRow
								leading={{ symbol: "flag.fill" }}
								title={copy.cardStartRound}
								accent
								chevron
								onPress={() =>
									router.dismissTo(
										simulate
											? `/setup/${courseId}?simulate=1`
											: `/setup/${courseId}`,
									)
								}
							/>
						</InsetList>
					</View>
				</ScrollView>
			</>
		);
	}

	const total = draft.holes.length;
	const filledFlags = check.card.holes.map(
		(h) => h.par !== undefined && h.strokeIndex !== undefined,
	);
	const decimal = (text: string) =>
		text.replace(/[.,]/, numbers.decimal(1.5)[1]);

	return (
		<>
			<NavHeader
				title={copy.cardTitle}
				left={{ label: t.common.cancel, onPress: () => router.back() }}
				right={{
					label: saving
						? copy.cardSave
						: dirty
							? copy.cardSave
							: copy.cardSaved,
					onPress: save,
					disabled: saving || !dirty || problems > 0,
				}}
			/>
			<Stack.Screen options={headerOptions} />
			<FormScreen>
				<View
					style={styles.summary}
					accessible
					accessibilityLiveRegion="polite"
				>
					<View style={styles.segments}>
						{filledFlags.map((filled, i) => (
							<View
								// biome-ignore lint/suspicious/noArrayIndexKey: one segment per hole, by position
								key={i}
								style={[
									styles.segment,
									{
										backgroundColor: filled
											? colors.accentFill
											: colors.surface2,
									},
								]}
							/>
						))}
					</View>
					<View style={styles.summaryLine}>
						<AppText variant="footnote" style={styles.flex}>
							{problems > 0 ? (
								<AppText
									variant="footnote"
									style={[styles.toFix, { color: colors.danger }]}
								>
									{plural(locale, problems, copy.cardToFix)}{" "}
								</AppText>
							) : null}
							{fmt(copy.cardProgress, {
								done: check.progress.filled,
								total,
							})}
						</AppText>
						{saving ? (
							<ActivityIndicator
								accessibilityLabel={copy.cardSave}
								color={colors.textMuted}
							/>
						) : null}
					</View>
					{saving && slow ? (
						<AppText variant="footnote">{copy.cardStillSaving}</AppText>
					) : null}
					{saveFailed ? (
						<AppText
							accessibilityRole="alert"
							variant="footnote"
							style={[styles.toFix, { color: colors.danger }]}
						>
							{copy.cardSaveFailed}
						</AppText>
					) : null}
				</View>

				<View pointerEvents={saving ? "none" : "auto"} style={styles.lists}>
					<InsetList
						header={copy.cardTees}
						footer={draft.tees.length === 0 ? copy.cardTeesFooter : undefined}
					>
						{draft.tees.map((tee) => (
							<InsetRow
								key={tee.marker}
								leading={{
									illustration: <TeeDot color={teeColor(tee.marker)} />,
									label: teeName(tee.marker, locale),
								}}
								title={teeName(tee.marker, locale)}
								secondary={teeSubtitle(copy, tee, byField, decimal)}
								chevron
								onPress={() =>
									!saving && setSheet({ kind: "tee", marker: tee.marker })
								}
							/>
						))}
						{free.length > 0 ? (
							<InsetRow
								leading={{ symbol: "plus" }}
								title={copy.cardAddTee}
								accent
								onPress={addTeeAsked}
							/>
						) : null}
						{picking
							? free.map((marker) => (
									<InsetRow
										key={marker}
										leading={{
											illustration: <TeeDot color={teeColor(marker)} />,
											label: teeName(marker, locale),
										}}
										title={teeName(marker, locale)}
										onPress={() => pickTee(marker)}
									/>
								))
							: null}
					</InsetList>

					<InsetList header={copy.cardHolesHeader}>
						{draft.holes.map((hole) => {
							const issue = holeIssue(byField, hole.number);
							return (
								<InsetRow
									key={hole.number}
									leading={
										issue
											? { symbol: "exclamationmark.triangle.fill" }
											: undefined
									}
									title={fmt(copy.cardHoleNumber, { n: hole.number })}
									secondary={holeSubtitle(copy, hole, issue)}
									chevron
									onPress={() =>
										!saving && setSheet({ kind: "hole", number: hole.number })
									}
								/>
							);
						})}
					</InsetList>
				</View>

				<View style={styles.lists}>
					<FormSection title={copy.cardDetails}>
						{(
							[
								["club", copy.cardClub],
								["name", copy.cardName],
								["city", copy.cardCity],
							] as const
						).map(([field, label]) => (
							<FormInlineTextRow
								key={field}
								label={label}
								value={draft[field]}
								invalid={byField.has(field)}
								accessibilityHint={byField.get(field)}
								editable={!saving}
								onChangeText={(value) =>
									update((d) => ({ ...d, [field]: value }))
								}
								autoCapitalize="words"
								autoCorrect={false}
								maxLength={80}
							/>
						))}
					</FormSection>
					{(["club", "name", "city"] as const).map((field) => {
						const m = byField.get(field);
						return m ? (
							<AppText
								key={field}
								accessibilityRole="alert"
								style={[styles.error, { color: colors.danger }]}
							>
								{m}
							</AppText>
						) : null;
					})}
					<SuggestedSwitch
						courseId={courseId}
						suggested={suggested}
						disabled={saving}
					/>
				</View>
			</FormScreen>

			{sheet?.kind === "hole" ? (
				<HoleSheet
					draft={draft}
					number={sheet.number}
					byField={byField}
					onHole={(number) => setSheet({ kind: "hole", number })}
					setHole={setHole}
					onClose={() => setSheet(null)}
				/>
			) : null}
			{sheet?.kind === "tee"
				? (() => {
						const tee = draft.tees.find((x) => x.marker === sheet.marker);
						return tee ? (
							<TeeSheet
								tee={tee}
								byField={byField}
								setTee={setTee}
								onRemove={() => void removeTeeAsked(tee.marker)}
								onClose={() => setSheet(null)}
							/>
						) : null;
					})()
				: null}
		</>
	);
}

/**
 * "Suggested to Fairway", applied at once through `setSuggested` like the
 * web, outside the draft (board b2). Flips back with a toast on failure.
 */
function SuggestedSwitch({
	courseId,
	suggested,
	disabled,
}: {
	courseId: Id<"courses">;
	suggested: boolean;
	/** While the card saves. */
	disabled: boolean;
}) {
	const { t } = useI18n();
	const toast = useToast();
	const setSuggested = useMutation(api.courses.setSuggested);
	const [pending, setPending] = useState<boolean | null>(null);
	return (
		<FormSection>
			<FormSwitchRow
				label={t.courses.cardSuggested}
				value={pending ?? suggested}
				disabled={disabled || pending !== null}
				onValueChange={async (next) => {
					setPending(next);
					try {
						// Held until Convex answers: a late answer is not a failure.
						await setSuggested({ courseId, suggested: next });
					} catch {
						toast.error(t.courses.cardSuggestFailed);
					} finally {
						setPending(null);
					}
				}}
			/>
		</FormSection>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		summary: { gap: spacing.sm, paddingHorizontal: spacing.md },
		segments: { flexDirection: "row", gap: 2 },
		segment: { flex: 1, height: 6, borderRadius: radius.sm },
		summaryLine: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.sm,
		},
		toFix: { fontWeight: "600" },
		lists: { gap: metrics.sectionGap },
		error: { fontWeight: "600", paddingHorizontal: spacing.md },
		flex: { flex: 1 },
		center: { textAlign: "center" },
		ready: {
			alignItems: "center",
			paddingHorizontal: metrics.screenGutter,
			paddingTop: spacing.xxl,
			paddingBottom: spacing.xxl,
			gap: spacing.md,
		},
		check: {
			width: 64,
			height: 64,
			borderRadius: 32,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.surface2,
		},
		readyList: { alignSelf: "stretch", marginTop: spacing.md },
	});
