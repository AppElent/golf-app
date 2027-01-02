import { useAuth } from "@clerk/expo";
import { isConvexError } from "@fairway/core/convex-failures";
import { detailIssues, type ScorecardIssue } from "@fairway/core/scorecard";
import { useConvex, useConvexConnectionState, useMutation } from "convex/react";
import { Stack, usePreventRemove, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	StyleSheet,
	type TextInputInstance,
	View,
} from "react-native";
import { api, type Id } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { useConfirm } from "../../../ui/confirm-dialog";
import {
	FormInlineTextRow,
	FormScreen,
	FormSection,
	FormSegmentedRow,
	FormSwitchRow,
} from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { AppText } from "../../../ui/text";
import {
	createKey,
	forgetCreate,
	type SentCreate,
	sentCreate,
	trackCreate,
	useLateAnswer,
} from "./pending-writes";
import {
	type CourseDetails,
	detailsDirty,
	issuesByField,
} from "./scorecard-model";

/**
 * Convex holds a mutation and resends it until it reconnects, and answers it
 * once. Past this the golfer is told the answer is late; the screen keeps
 * waiting for that one create and never sends a second (board a5).
 */
const SLOW_MS = 20_000;
/** How long Continue waits to check that an earlier create's course is unchanged. */
const CHECK_MS = 3_000;

type Failure =
	| { kind: "refused"; tooMany?: boolean; issues: ScorecardIssue[] }
	| { kind: "failed" };

const FIELDS = ["club", "name", "city"] as const;
type Field = (typeof FIELDS)[number];

/**
 * "New course from a scorecard" on the phone (APP-2330, boards a2–a5): the
 * club, course, city and hole count, then `courses.create` and the card editor
 * in its place, so Back from the editor returns to where this was opened.
 */
export function NewCourseScreen({ initialClub }: { initialClub: string }) {
	const router = useRouter();
	const { t, locale } = useI18n();
	const copy = t.courses;
	const colors = useTokens();
	const confirm = useConfirm();
	const connection = useConvexConnectionState();
	const create = useMutation(api.courses.create);
	const convex = useConvex();
	const { userId } = useAuth();

	const [details, setDetails] = useState<CourseDetails>({
		club: initialClub,
		name: "",
		city: "",
		holeCount: 18,
		suggest: true,
	});
	// Shown after Continue, and kept in step with each edit from then on.
	const [checked, setChecked] = useState(false);
	// From Continue until the one create answers; the form is read-only.
	const [creating, setCreating] = useState(false);
	const creatingNow = useRef(false);
	const [slow, setSlow] = useState(false);
	// While Continue checks an earlier create's course: read-only, one tap.
	const [checking, setChecking] = useState(false);
	const checkingNow = useRef(false);
	// The open question about throwing the form away, if any.
	const leaveAsked = useRef<Promise<boolean> | null>(null);
	const busy = creating || checking;
	// Left while the create was out: its late answer opens nothing.
	const abandoned = useRef(false);
	const late = useLateAnswer();
	useEffect(
		() => () => {
			abandoned.current = true;
		},
		[],
	);
	const [failure, setFailure] = useState<Failure | null>(null);
	const [leaving, setLeaving] = useState(false);
	const refs = {
		club: useRef<TextInputInstance>(null),
		name: useRef<TextInputInstance>(null),
		city: useRef<TextInputInstance>(null),
	};

	const localIssues = checked ? detailIssues(details) : [];
	const serverIssues = failure?.kind === "refused" ? failure.issues : [];
	const byField = issuesByField(copy, locale, [
		...localIssues,
		...serverIssues,
	]);

	const guarded = !leaving && (creating || detailsDirty(details, initialClub));
	usePreventRemove(guarded, async ({ repeat }) => {
		if (creatingNow.current) {
			// An answer while this is open waits for it; Leave drops that answer.
			const leave = await late.ask(
				confirm({
					title: copy.cardCreatePendingTitle,
					message: copy.cardCreatePendingMessage,
					confirmLabel: copy.cardLeave,
					cancelLabel: copy.cardWait,
				}),
				(answer) => answer,
			);
			if (!leave) return;
			abandoned.current = true;
			setLeaving(true);
			repeat();
			return;
		}
		const question = confirm({
			title: copy.cardDiscardTitle,
			message: copy.cardDetailsDiscardMessage,
			confirmLabel: copy.cardDiscard,
			cancelLabel: copy.cardKeepEditing,
			destructive: true,
		});
		// A check that answers meanwhile waits for this choice.
		leaveAsked.current = question;
		const discard = await question.finally(() => {
			if (leaveAsked.current === question) leaveAsked.current = null;
		});
		if (!discard) return;
		// A check still out acts on nothing once the form is gone.
		abandoned.current = true;
		setLeaving(true);
		repeat();
	});

	const update = (patch: Partial<CourseDetails>) => {
		if (creatingNow.current || checkingNow.current) return;
		setDetails((d) => ({ ...d, ...patch }));
		// A refusal named the old value; the next Continue asks again.
		if (failure?.kind === "refused") setFailure(null);
	};

	const openEditor = (courseId: string) => {
		setLeaving(true);
		router.replace({
			pathname: "/scorecard/[courseId]",
			params: { courseId },
		});
	};

	/** Waits for a sent create, this screen's or an earlier one's. */
	const follow = (sent: SentCreate) => {
		creatingNow.current = true;
		setCreating(true);
		setFailure(null);
		const timer = setTimeout(() => setSlow(true), SLOW_MS);
		sent.promise
			.then(
				(courseId) => {
					late.run(() => {
						if (!abandoned.current) openEditor(courseId);
					});
				},
				(error: unknown) => {
					// Convex answered: the create ran and threw, so nothing was made.
					if (!abandoned.current) {
						setFailure(refusal(error) ?? { kind: "failed" });
					}
				},
			)
			.finally(() => {
				clearTimeout(timer);
				creatingNow.current = false;
				setCreating(false);
				setSlow(false);
			});
	};

	const submit = async () => {
		if (creatingNow.current || checkingNow.current) return;
		setChecked(true);
		const issues = detailIssues(details);
		if (issues.length > 0) {
			refs[issues[0].field as Field].current?.focus();
			return;
		}
		// The app shell only shows this signed in; no account, no shared key.
		const key = createKey(userId ?? "", details);
		let earlier = sentCreate(key);
		// A form left while its create was out: wait for that one.
		if (earlier && earlier.courseId === undefined) {
			follow(earlier);
			return;
		}
		// A course renamed or deleted since is no longer the one asked for.
		if (earlier?.courseId) {
			checkingNow.current = true;
			setChecking(true);
			const same = await stillMade(key, earlier.courseId)
				.then(async (answer) => {
					// Discard or keep editing decides first.
					while (leaveAsked.current) await leaveAsked.current.catch(() => {});
					return answer;
				})
				.finally(() => {
					checkingNow.current = false;
					setChecking(false);
				});
			// Left while it checked: prompt, open and send nothing.
			if (abandoned.current) return;
			if (!same) {
				forgetCreate(key);
				earlier = undefined;
			}
		}
		// That create already made this course: open it, or knowingly make another.
		if (earlier?.courseId) {
			const made = earlier.courseId;
			let makeNew = false;
			const open = await confirm({
				title: fmt(copy.cardCreateFound, {
					course: fmt(copy.cardCreateFoundCourse, {
						name: earlier.name,
						holes: details.holeCount,
					}),
				}),
				confirmLabel: copy.cardCreateOpen,
				alternative: {
					label: copy.cardCreateNew,
					onPress: () => {
						makeNew = true;
					},
				},
			});
			if (open) {
				openEditor(made);
				return;
			}
			if (!makeNew) return;
			forgetCreate(key);
		}
		// Offline: nothing is sent, so nothing can be made twice.
		if (connection.hasEverConnected && !connection.isWebSocketConnected) {
			setFailure({ kind: "failed" });
			return;
		}
		follow(
			trackCreate(
				key,
				details.name.trim(),
				create({
					club: details.club,
					name: details.name,
					city: details.city,
					holeCount: details.holeCount,
					suggest: details.suggest,
				}),
			),
		);
	};

	/** Whether the course a create made still has the details it was made with. */
	const stillMade = async (key: string, courseId: Id<"courses">) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			// Offline the query waits for the connection; the golfer should not.
			const live = await Promise.race([
				convex.query(api.courses.get, { courseId }),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => reject(new Error("timeout")), CHECK_MS);
				}),
			]);
			return (
				live !== null &&
				!live.course.retired &&
				createKey(userId ?? "", {
					club: live.course.club ?? "",
					name: live.course.name,
					holeCount: live.holes.length,
				}) === key
			);
		} catch {
			// Unknown, so keep offering it: a second course is the worse mistake.
			return true;
		} finally {
			clearTimeout(timer);
		}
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

	const fieldErrors = FIELDS.flatMap((f) => {
		const m = byField.get(f);
		return m ? [m] : [];
	});
	const failureText =
		failure?.kind === "refused"
			? failure.tooMany
				? copy.cardTooManyCourses
				: undefined
			: failure?.kind === "failed"
				? copy.cardCreateFailed
				: undefined;

	const text = (
		field: Field,
		label: string,
		placeholder: string | undefined,
		next?: Field,
	) => (
		<FormInlineTextRow
			ref={refs[field]}
			label={label}
			placeholder={placeholder}
			value={details[field]}
			invalid={byField.has(field)}
			accessibilityHint={byField.get(field)}
			editable={!busy}
			onChangeText={(value) => update({ [field]: value })}
			autoCapitalize="words"
			autoCorrect={false}
			maxLength={80}
			returnKeyType={next ? "next" : "done"}
			submitBehavior={next ? "submit" : "blurAndSubmit"}
			onSubmitEditing={() => next && refs[next].current?.focus()}
		/>
	);

	return (
		<>
			<NavHeader
				title={copy.cardNewTitle}
				left={{ label: t.common.cancel, onPress: () => router.back() }}
				right={{
					label: copy.cardContinue,
					onPress: () => void submit(),
					disabled: busy,
				}}
			/>
			<Stack.Screen options={headerOptions} />
			<FormScreen>
				<AppText variant="secondary" style={styles.intro}>
					{copy.cardIntro}
				</AppText>
				<View style={styles.group}>
					<FormSection>
						{text("club", copy.cardClub, copy.cardClubPlaceholder, "name")}
						{text("name", copy.cardName, copy.cardNamePlaceholder, "city")}
						{text("city", copy.cardCity, undefined)}
					</FormSection>
					{fieldErrors.map((m) => (
						<AppText
							key={m}
							accessibilityRole="alert"
							style={[styles.error, { color: colors.danger }]}
						>
							{m}
						</AppText>
					))}
				</View>
				<View
					pointerEvents={busy ? "none" : "auto"}
					accessibilityState={{ disabled: busy }}
				>
					<FormSection footer={copy.cardHolesFooter}>
						<FormSegmentedRow
							label={copy.cardHoles}
							options={[
								{ value: "9", label: "9" },
								{ value: "18", label: "18" },
							]}
							value={String(details.holeCount) as "9" | "18"}
							onChange={(v) => update({ holeCount: v === "9" ? 9 : 18 })}
						/>
					</FormSection>
				</View>
				<FormSection footer={copy.cardSuggestFooter}>
					<FormSwitchRow
						label={copy.cardSuggest}
						value={details.suggest}
						disabled={busy}
						onValueChange={(suggest) => update({ suggest })}
					/>
				</FormSection>
				{creating ? (
					<View style={styles.pending} accessibilityLiveRegion="polite">
						<ActivityIndicator
							accessibilityLabel={copy.cardContinue}
							color={colors.textMuted}
						/>
						{slow ? (
							<AppText variant="secondary" style={styles.center}>
								{copy.cardCreateUnsure}
							</AppText>
						) : null}
					</View>
				) : failureText ? (
					<View style={styles.failed} accessibilityRole="alert">
						<SymbolView
							name={{
								ios: "exclamationmark.triangle.fill",
								android: "warning",
							}}
							size={14}
							tintColor={colors.danger}
						/>
						<AppText
							style={[styles.error, styles.flex, { color: colors.danger }]}
						>
							{failureText}
						</AppText>
					</View>
				) : null}
			</FormScreen>
		</>
	);
}

/** A definitive refusal: nothing was made. */
function refusal(error: unknown): Failure | null {
	if (!isConvexError(error)) return null;
	const data = error.data as
		| { code?: string; issues?: ScorecardIssue[] }
		| undefined;
	if (data?.code === "tooManyCourses") {
		return { kind: "refused", tooMany: true, issues: [] };
	}
	if (data?.code === "invalidScorecard") {
		return { kind: "refused", issues: data.issues ?? [] };
	}
	return null;
}

const styles = StyleSheet.create({
	intro: { paddingHorizontal: spacing.md },
	group: { gap: spacing.sm },
	error: { fontWeight: "600", paddingHorizontal: spacing.md },
	failed: {
		flexDirection: "row",
		gap: spacing.sm,
		alignItems: "flex-start",
		paddingHorizontal: spacing.md,
	},
	flex: { flex: 1 },
	pending: { gap: spacing.sm, paddingHorizontal: spacing.md },
	center: { textAlign: "center" },
});
