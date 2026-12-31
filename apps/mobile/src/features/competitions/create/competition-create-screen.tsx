import type {
	CompetitionFormat,
	CompetitionScoring,
} from "@fairway/core/competition";
import { NAME_MAX } from "@fairway/core/competition";
import { detectLoops, selectLoops } from "@fairway/core/loops";
import { useMutation } from "convex/react";
import { usePreventRemove, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery, useQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { ChoiceGrid, ChoiceTile } from "../../../ui/choice-tile";
import { useConfirm } from "../../../ui/confirm-dialog";
import {
	FormChoiceRow,
	FormScreen,
	FormSearchField,
	FormSection,
	FormSegmentedRow,
	FormTextField,
	TextAction,
} from "../../../ui/form";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import {
	loopTileDetail,
	toggleLoopPick,
} from "../../rounds/setup/round-setup-model";
import { competitionErrorText } from "../competition-error";
import {
	courseMatches,
	createIssues,
	localDay,
	ratedTees,
} from "./competition-create-model";

/** Create a competition on a course the organiser can see (APP-1731). */
export function CompetitionCreateScreen() {
	const { t } = useI18n();
	const router = useRouter();
	const toast = useToast();
	const create = useMutation(api.competitions.create);
	const courses = useQuery(api.courses.list);
	const settings = useQuery(api.settings.get);
	const [name, setName] = useState("");
	const [date, setDate] = useState(() => localDay(new Date()));
	const [query, setQuery] = useState("");
	const [courseId, setCourseId] = useState<Id<"courses"> | null>(null);
	const [teeId, setTeeId] = useState<Id<"tees"> | null>(null);
	const [picks, setPicks] = useState<number[]>([]);
	const [format, setFormat] = useState<CompetitionFormat>("stableford");
	const [scoring, setScoring] = useState<CompetitionScoring>("net");
	const [tried, setTried] = useState(false);
	const [busy, setBusy] = useState(false);
	const confirm = useConfirm();
	// Back or swipe-back over a started setup asks first, also while it is
	// being created: if that fails, the setup is still here to retry. A
	// created competition or a confirmed discard lifts the guard.
	const [leaving, setLeaving] = useState(false);
	const [created, setCreated] = useState<string | null>(null);
	const dirty =
		!leaving && created === null && (name.trim() !== "" || courseId !== null);
	// Opened once the guard is down, so the replace is not caught by it.
	useEffect(() => {
		if (created === null) return;
		router.replace({
			pathname: "/competitions/[competitionId]",
			params: { competitionId: created },
		});
	}, [created, router]);
	usePreventRemove(dirty, async ({ repeat }) => {
		const ok = await confirm({
			title: t.competitions.discardCreateTitle,
			message: t.competitions.discardCreateMessage,
			confirmLabel: t.competitions.discard,
			destructive: true,
		});
		if (!ok) return;
		setLeaving(true);
		repeat();
	});
	// Live only: the tees and holes seed the competition, so a cached copy
	// would copy an outdated scorecard into it.
	const detail = useLiveQuery(
		api.courses.get,
		courseId ? { courseId } : "skip",
	);

	const tees = useMemo(() => (detail ? ratedTees(detail.tees) : []), [detail]);
	const loops = useMemo(
		() => (detail ? detectLoops(detail.holes) : []),
		[detail],
	);
	const selection = detail
		? selectLoops(detail.holes, loops, picks)
		: { holeRefs: [], incomplete: [], label: "", par: 0, parHoles: 0 };
	const issues = createIssues({
		name,
		date,
		courseId,
		teeId,
		holeRefs: selection.holeRefs,
		incomplete: selection.incomplete,
	});
	const c = t.competitions;
	const show = (issue: (typeof issues)[number]) =>
		tried && issues.includes(issue) ? c[issue] : undefined;

	const pickCourse = (id: Id<"courses">) => {
		setCourseId(id);
		setTeeId(null);
		setPicks([]);
	};
	// Seed the tee and holes once the course's card arrives: the first rated
	// tee, and 18 holes where the course has two loops.
	const seeded = detail?.course._id ?? null;
	useEffect(() => {
		if (seeded === null) return;
		setTeeId((prev) => prev ?? tees[0]?._id ?? null);
		setPicks((prev) =>
			prev.length > 0 || loops.length === 0
				? prev
				: loops.length >= 2
					? [0, 1]
					: [0],
		);
	}, [seeded, tees, loops]);

	async function onCreate() {
		setTried(true);
		if (issues.length > 0 || !courseId || !teeId) return;
		setBusy(true);
		try {
			const { competitionId } = await create({
				name: name.trim(),
				date,
				courseId,
				teeId,
				holeRefs: selection.holeRefs,
				loopLabel: loops.length > 1 ? selection.label : undefined,
				format,
				scoring,
			});
			setCreated(competitionId);
		} catch (e) {
			toast.error(competitionErrorText(c.errors, e, c.createError));
		} finally {
			setBusy(false);
		}
	}

	const course = courses?.find((x) => x._id === courseId);
	return (
		<FormScreen
			primaryAction={{ label: c.create, onPress: onCreate, loading: busy }}
		>
			{/* Locked while creating: the competition takes the values sent. */}
			<View
				testID="competition-form"
				pointerEvents={busy ? "none" : "auto"}
				accessibilityState={{ busy }}
			>
				<FormSection>
					<FormTextField
						label={c.name}
						placeholder={c.namePlaceholder}
						value={name}
						onChangeText={setName}
						maxLength={NAME_MAX}
						error={show("nameRequired")}
					/>
					<FormTextField
						label={c.date}
						value={date}
						onChangeText={setDate}
						keyboardType="numbers-and-punctuation"
						autoCorrect={false}
						error={show("dateInvalid")}
					/>
				</FormSection>

				<FormSection title={c.course} footer={show("pickCourse")}>
					{course ? (
						<FormChoiceRow
							label={course.name}
							secondary={course.city}
							selected
							role="radio"
							onPress={() => setCourseId(null)}
						/>
					) : null}
					{course ? (
						<TextAction
							label={c.courseChange}
							onPress={() => setCourseId(null)}
						/>
					) : null}
					{course ? null : (
						<FormSearchField
							label={c.courseSearch}
							value={query}
							onChangeText={setQuery}
						/>
					)}
					{course
						? null
						: courses === undefined
							? [<SkeletonList key="loading" rows={3} />]
							: courseMatches(
									courses,
									query,
									settings?.homeCourseId ?? null,
								).map((x) => (
									<FormChoiceRow
										key={x._id}
										label={x.name}
										secondary={x.city}
										selected={false}
										role="radio"
										onPress={() => pickCourse(x._id)}
									/>
								))}
				</FormSection>

				{courseId && detail === undefined ? <SkeletonList rows={3} /> : null}

				{detail ? (
					<FormSection
						title={c.tee}
						footer={tees.length === 0 ? c.noRatedTees : c.teeHint}
					>
						{tees.map((tee) => (
							<FormChoiceRow
								key={tee._id}
								label={tee.name}
								secondary={`${tee.courseRating} / ${tee.slopeRating}`}
								selected={tee._id === teeId}
								role="radio"
								onPress={() => setTeeId(tee._id)}
							/>
						))}
					</FormSection>
				) : null}

				{detail && loops.length > 0 ? (
					<FormSection
						title={c.holes}
						footer={show("pickHoles") ?? show("incompleteHoles") ?? c.holesHint}
					>
						<ChoiceGrid label={c.holes}>
							{loops.map((loop, i) => {
								const count = picks.filter((p) => p === i).length;
								return (
									<ChoiceTile
										key={loop.label}
										label={fmt(t.setup.loop, { label: loop.label })}
										detail={loopTileDetail(
											selectLoops(detail.holes, loops, [i]),
											count,
											null,
											t.setup,
										)}
										selected={count > 0}
										onPress={() => setPicks((prev) => toggleLoopPick(prev, i))}
									/>
								);
							})}
						</ChoiceGrid>
					</FormSection>
				) : null}

				<FormSection>
					<FormSegmentedRow
						label={c.format}
						options={[
							{ value: "stableford", label: c.stableford },
							{ value: "stroke", label: c.stroke },
						]}
						value={format}
						onChange={setFormat}
					/>
					<FormSegmentedRow
						label={c.scoring}
						options={[
							{ value: "net", label: c.net },
							{ value: "gross", label: c.gross },
						]}
						value={scoring}
						onChange={setScoring}
					/>
				</FormSection>
				{tried && issues.length > 0 ? (
					<AppText variant="footnote" accessibilityRole="alert">
						{c[issues[0]]}
					</AppText>
				) : null}
			</View>
		</FormScreen>
	);
}
