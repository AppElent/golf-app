/**
 * The first run (APP-1247, `designs/home/home_final.md`): handicap, home
 * course, bag. Every step can be skipped; what is skipped stays on Home as a
 * checklist row until it is done in Profile.
 */
import type { BagPresetSize } from "@fairway/core/club-suggest";
import { parseHandicapIndex } from "@fairway/core/handicap";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Id } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { useQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { ChoiceTile } from "../../../ui/choice-tile";
import {
	FormChoiceRow,
	FormScreen,
	FormSearchField,
	FormSection,
	GroupedSurface,
} from "../../../ui/form";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { pickerCourses } from "../../courses/picker/course-picker-model";
import { useCurrentPosition } from "../../location/position/use-current-position";
import { HandicapField } from "../../profile/settings/handicap-field";
import { joinHandicapText } from "../../profile/settings/handicap-field-model";

const STEPS = 3;
/** Search results shown at once; the search narrows the rest. */
const COURSE_ROWS = 8;

export function FirstRunScreen() {
	const { t } = useI18n();
	const router = useRouter();
	const toast = useToast();
	const [step, setStep] = useState(0);
	const [saving, setSaving] = useState(false);
	const [handicap, setHandicap] = useState({ plus: false, digits: "" });
	const [courseId, setCourseId] = useState<Id<"courses"> | null>(null);
	const [bag, setBag] = useState<BagPresetSize | null>(null);
	const updateSettings = useMutation(api.settings.update);
	const createPreset = useMutation(api.clubs.createPreset);

	const parsed = parseHandicapIndex(joinHandicapText(handicap));

	/** Seen once it is finished or skipped: a run cut short comes back. */
	function close() {
		writePreference(PREFERENCE_KEYS.firstRunSeen, String(Date.now()));
		router.back();
	}

	function advance() {
		if (step < STEPS - 1) setStep(step + 1);
		else close();
	}

	const canSave =
		step === 0
			? parsed.valid && parsed.value !== null
			: step === 1
				? courseId !== null
				: bag !== null;

	/**
	 * Saves this step, then goes on; a failed save stays here. Only Skip goes
	 * on without saving: the keyboard's return key must not pass a bad index.
	 */
	async function save() {
		if (!canSave || saving) return;
		setSaving(true);
		try {
			if (step === 0) await updateSettings({ handicapIndex: parsed.value });
			else if (step === 1 && courseId)
				await updateSettings({ homeCourseId: courseId });
			else if (bag) await createPreset({ size: bag });
			advance();
		} catch (e) {
			toast.error(convexErrorMessage(e, t.firstRun.saveError));
		} finally {
			setSaving(false);
		}
	}

	return (
		<FormScreen
			header={<StepBar step={step} onSkip={advance} disabled={saving} />}
			primaryAction={{
				label: step === STEPS - 1 ? t.firstRun.done : t.firstRun.next,
				onPress: () => void save(),
				loading: saving,
				disabled: !canSave,
			}}
		>
			{step === 0 ? (
				<>
					<StepTitle
						title={t.firstRun.handicapTitle}
						body={t.firstRun.handicapBody}
					/>
					<GroupedSurface>
						<HandicapField
							appearance="hero"
							label={t.profile.handicap}
							value={handicap}
							onChange={setHandicap}
							autoFocus
							onSubmitEditing={() => void save()}
							error={parsed.valid ? undefined : t.profile.handicapInvalid}
						/>
					</GroupedSurface>
					{parsed.valid ? (
						<AppText variant="footnote">{t.firstRun.handicapHint}</AppText>
					) : null}
				</>
			) : step === 1 ? (
				<>
					<StepTitle
						title={t.firstRun.courseTitle}
						body={t.firstRun.courseBody}
					/>
					<CourseChoice value={courseId} onChange={setCourseId} />
				</>
			) : (
				<>
					<StepTitle title={t.firstRun.bagTitle} body={t.firstRun.bagBody} />
					<BagChoice value={bag} onChange={setBag} />
					<AppText variant="footnote">{t.firstRun.bagPutter}</AppText>
				</>
			)}
		</FormScreen>
	);
}

function StepBar({
	step,
	onSkip,
	disabled,
}: {
	step: number;
	onSkip: () => void;
	disabled: boolean;
}) {
	const { t } = useI18n();
	const styles = useThemedStyles(createStyles);
	const insets = useSafeAreaInsets();
	return (
		<View style={[styles.bar, { paddingTop: insets.top + spacing.sm }]}>
			<View
				style={styles.dots}
				accessible
				accessibilityRole="progressbar"
				accessibilityLabel={fmt(t.firstRun.step, { n: step + 1 })}
				// iOS reads now / (max - min): from 0 it says 33, 67 and 100 percent.
				accessibilityValue={{ min: 0, max: STEPS, now: step + 1 }}
			>
				{Array.from({ length: STEPS }, (_, i) => (
					<View
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed steps
						key={i}
						style={[styles.dot, i === step && styles.dotOn]}
					/>
				))}
			</View>
			<AppText variant="footnote" importantForAccessibility="no">
				{fmt(t.firstRun.step, { n: step + 1 })}
			</AppText>
			<Pressable
				accessibilityRole="button"
				onPress={onSkip}
				disabled={disabled}
				hitSlop={spacing.sm}
				style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
			>
				<AppText variant="control" style={styles.skipText}>
					{t.firstRun.skip}
				</AppText>
			</Pressable>
		</View>
	);
}

function StepTitle({ title, body }: { title: string; body: string }) {
	return (
		<View style={{ gap: spacing.xs }}>
			<AppText variant="display" accessibilityRole="header">
				{title}
			</AppText>
			<AppText variant="secondary">{body}</AppText>
		</View>
	);
}

function CourseChoice({
	value,
	onChange,
}: {
	value: Id<"courses"> | null;
	onChange: (id: Id<"courses">) => void;
}) {
	const { t } = useI18n();
	const courses = useQuery(api.courses.list);
	// Nearest first only when location is already allowed; never asks.
	const { state } = useCurrentPosition({ passive: true });
	const [query, setQuery] = useState("");
	if (courses === undefined) return <SkeletonList rows={4} />;
	const matching = pickerCourses(courses, {
		query,
		position: state.status === "ready" ? state.position : null,
		homeCourseId: null,
	});
	const chosen = courses.find((c) => c._id === value);
	// The chosen course stays in view while the search moves on.
	const top = matching.slice(0, COURSE_ROWS);
	const rows =
		chosen && !top.some((c) => c._id === chosen._id) ? [chosen, ...top] : top;
	return (
		<>
			<GroupedSurface style={{ padding: 0 }}>
				<FormSearchField
					label={t.courses.search}
					value={query}
					onChangeText={setQuery}
				/>
			</GroupedSurface>
			{rows.length > 0 ? (
				<FormSection>
					{rows.map((course) => (
						<FormChoiceRow
							key={course._id}
							role="radio"
							label={course.name}
							secondary={course.city}
							selected={course._id === value}
							onPress={() => onChange(course._id)}
						/>
					))}
				</FormSection>
			) : (
				<AppText variant="footnote">
					{fmt(t.courses.noMatch, { query })}
				</AppText>
			)}
		</>
	);
}

function BagChoice({
	value,
	onChange,
}: {
	value: BagPresetSize | null;
	onChange: (size: BagPresetSize) => void;
}) {
	const { t } = useI18n();
	const presets: { size: BagPresetSize; name: string; clubs: string }[] = [
		{ size: 7, name: t.firstRun.bagHalf, clubs: t.firstRun.bagHalfClubs },
		{
			size: 13,
			name: t.firstRun.bagStandard,
			clubs: t.firstRun.bagStandardClubs,
		},
		{ size: 14, name: t.firstRun.bagFull, clubs: t.firstRun.bagFullClubs },
	];
	return (
		<View style={{ gap: spacing.sm }}>
			{presets.map((preset) => (
				<ChoiceTile
					key={preset.size}
					label={`${preset.size} · ${preset.name}`}
					detail={preset.clubs}
					accessibilityLabel={`${fmt(t.firstRun.bagClubs, { count: preset.size })}, ${preset.name}. ${preset.clubs}`}
					selected={value === preset.size}
					onPress={() => onChange(preset.size)}
				/>
			))}
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		bar: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			gap: spacing.md,
			paddingHorizontal: metrics.screenGutter,
			paddingBottom: spacing.sm,
			backgroundColor: colors.bg,
		},
		dots: { flexDirection: "row", gap: 6, minWidth: 60 },
		dot: {
			width: 8,
			height: 8,
			borderRadius: radius.pill,
			backgroundColor: colors.borderStrong,
		},
		dotOn: { width: 22, backgroundColor: colors.accentFill },
		skip: { minHeight: metrics.hitTarget, justifyContent: "center" },
		skipText: { color: colors.accent },
		pressed: { opacity: 0.6 },
	});
