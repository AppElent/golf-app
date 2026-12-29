import { isConvexError } from "@fairway/core/convex-failures";
import { detailIssues, type ScorecardIssue } from "@fairway/core/scorecard";
import { useConvex, useConvexConnectionState, useMutation } from "convex/react";
import { Stack, usePreventRemove, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	StyleSheet,
	type TextInputInstance,
	View,
} from "react-native";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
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
	type CourseDetails,
	createdSince,
	detailsDirty,
	issuesByField,
} from "./scorecard-model";

/**
 * Convex holds a mutation until it reconnects; past this the golfer is told
 * the course may or may not exist, and a retry checks before making another.
 */
const CREATE_TIMEOUT_MS = 20_000;
/** A course "since the screen opened" when the list wasn't read at open. */
const CLOCK_SLACK_MS = 120_000;

type Failure =
	| { kind: "refused"; tooMany?: boolean; issues: ScorecardIssue[] }
	| { kind: "offline" }
	| { kind: "unsure" };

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
	const convex = useConvex();
	const connection = useConvexConnectionState();
	const create = useMutation(api.courses.create);

	const [details, setDetails] = useState<CourseDetails>({
		club: initialClub,
		name: "",
		city: "",
		holeCount: 18,
		suggest: true,
	});
	// Shown after Continue, and kept in step with each edit from then on.
	const [checked, setChecked] = useState(false);
	const [creating, setCreating] = useState(false);
	const creatingNow = useRef(false);
	const [failure, setFailure] = useState<Failure | null>(null);
	const [leaving, setLeaving] = useState(false);
	const refs = {
		club: useRef<TextInputInstance>(null),
		name: useRef<TextInputInstance>(null),
		city: useRef<TextInputInstance>(null),
	};

	// The own courses at open: one that appears after a lost answer may be
	// this screen's.
	const list = useQuery(api.courses.list);
	const openedAt = useRef(Date.now());
	const before = useRef<Set<string> | null>(null);
	if (list && before.current === null) {
		before.current = new Set(list.map((c) => c._id));
	}

	const localIssues = checked ? detailIssues(details) : [];
	const serverIssues = failure?.kind === "refused" ? failure.issues : [];
	const byField = issuesByField(copy, locale, [
		...localIssues,
		...serverIssues,
	]);

	const dirty = !leaving && detailsDirty(details, initialClub);
	usePreventRemove(dirty, async ({ repeat }) => {
		const discard = await confirm({
			title: copy.cardDiscardTitle,
			message: copy.cardDetailsDiscardMessage,
			confirmLabel: copy.cardDiscard,
			cancelLabel: copy.cardKeepEditing,
			destructive: true,
		});
		if (!discard) return;
		setLeaving(true);
		repeat();
	});

	const update = (patch: Partial<CourseDetails>) => {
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

	/** After a lost answer: the course the lost create may have made. */
	const madeBefore = async (): Promise<
		{ _id: Id<"courses">; name: string } | null | "unknown"
	> => {
		try {
			const now = await convex.query(api.courses.list, {});
			const known = before.current;
			const fresh = createdSince(now, known ?? new Set(), details).filter(
				(c) =>
					known !== null ||
					c._creationTime >= openedAt.current - CLOCK_SLACK_MS,
			);
			const sized = [];
			for (const c of fresh) {
				const detail = await convex.query(api.courses.get, {
					courseId: c._id,
				});
				if (detail?.holes.length === details.holeCount) sized.push(c);
			}
			return sized.length === 1 ? sized[0] : null;
		} catch {
			return "unknown";
		}
	};

	const submit = async () => {
		if (creatingNow.current) return;
		setChecked(true);
		const issues = detailIssues(details);
		if (issues.length > 0) {
			refs[issues[0].field as Field].current?.focus();
			return;
		}
		// Offline: nothing is sent, so nothing can be made twice.
		if (connection.hasEverConnected && !connection.isWebSocketConnected) {
			setFailure({ kind: "offline" });
			return;
		}
		creatingNow.current = true;
		setCreating(true);
		try {
			if (failure?.kind === "unsure") {
				const found = await madeBefore();
				if (found === "unknown") {
					setFailure({ kind: "unsure" });
					return;
				}
				if (found) {
					let makeNew = false;
					const open = await confirm({
						title: fmt(copy.cardCreateFound, {
							course: `${found.name} ${details.holeCount} holes`,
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
						openEditor(found._id);
						return;
					}
					if (!makeNew) return;
				}
			}
			setFailure(null);
			const courseId = await withTimeout(
				create({
					club: details.club,
					name: details.name,
					city: details.city,
					holeCount: details.holeCount,
					suggest: details.suggest,
				}),
				CREATE_TIMEOUT_MS,
			);
			openEditor(courseId);
		} catch (error) {
			setFailure(refusal(error) ?? { kind: "unsure" });
		} finally {
			creatingNow.current = false;
			setCreating(false);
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
			: failure?.kind === "offline"
				? copy.cardCreateFailed
				: failure?.kind === "unsure"
					? copy.cardCreateUnsure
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
			editable={!creating}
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
					disabled: creating,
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
				<FormSection footer={copy.cardSuggestFooter}>
					<FormSwitchRow
						label={copy.cardSuggest}
						value={details.suggest}
						disabled={creating}
						onValueChange={(suggest) => update({ suggest })}
					/>
				</FormSection>
				{creating ? (
					<ActivityIndicator
						accessibilityLabel={copy.cardContinue}
						color={colors.textMuted}
					/>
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

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error("Timed out.")), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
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
});
