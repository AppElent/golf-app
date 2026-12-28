/**
 * The on-course screen (Golfshot layout): the hole fills the screen, the
 * controls float over it in glass. Distances come from GPS, or from the tee
 * until there is a fix.
 */

import { type Club, effectiveBag } from "@fairway/core/club-suggest";
import { holeLabel, type Units } from "@fairway/core/format";
import { bearingDegrees, type LatLng } from "@fairway/core/geo";
import { stepAlongPlay } from "@fairway/core/hole-view";
import { isScorecardCourse } from "@fairway/core/scorecard";
import { learnedBag } from "@fairway/core/shots";
import type { HoleAverages } from "@fairway/core/stats";
import { useConvexConnectionState, useMutation } from "convex/react";
import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../../convex/api";
import {
	useLiveQuery,
	useOptionalQuery,
	useQuery,
} from "../../../convex/query-cache";
import { useAnnounceChange } from "../../../feedback/announce";
import { fmt, useI18n } from "../../../i18n";
import { course, spacing } from "../../../theme";
import type { CourseDetail } from "../../courses/course-detail";
import { useLockedGps } from "../../location/background/use-locked-gps";
import { useWatchPosition } from "../../location/position/use-watch-position";
import { useTraceRound } from "../../location/trace/trace-recorder";
import { useUnits } from "../../profile/use-units";
import { NoActiveRound } from "../../rounds/components/no-active-round";
import { useGame } from "../../rounds/formats/use-game";
import { useOptionalOutbox } from "../../rounds/outbox/outbox-context";
import { syncNotice } from "../../rounds/outbox/sync-notice";
import { useRoundReminderOnPlay } from "../../rounds/reminder/use-round-reminder-on-play";
import {
	type ActiveRound,
	useActiveRound,
	useDisplayedActiveRound,
} from "../../rounds/use-active-round";
import { useEndSimulation } from "../../simulation/mode/use-end-simulation";
import { useWatchDistances } from "../../watch/round/use-watch-distances";
import { useRingZoom } from "../hole/ring-zoom";
import { HoleListSheet } from "../hole-list/hole-list-sheet";
import { hudLayout, isLargeHudText, playLayout } from "../hud/hud-layout";
import type { HoleNote } from "../offline/offline-round";
import { HoleNoteSheet, type NoteDraft } from "./hole-note-sheet";
import { HoleReminder, holeNoteAction } from "./hole-reminder";
import { PlayBottomBar } from "./play-bottom-bar";
import { PlayClubTray } from "./play-club-tray";
import { PlayHoleView, PlayNoMap } from "./play-hole-view";
import { PlayLoading } from "./play-loading";
import { PlayMapAccess } from "./play-map-access";
import {
	aimLegs,
	defaultTarget,
	greenPlaysMeters,
	nextTeeAction,
	nextTeeHole,
	pillScore,
	playerPosition,
	playStatus,
	scoreSoFar,
	weakAccuracy,
	windDisplay,
} from "./play-model";
import { PlayNextTeeOffer } from "./play-next-tee-offer";
import { playNotice } from "./play-notice";
import { PlayRail } from "./play-rail";
import { PlayResetTarget } from "./play-reset-target";
import { PlaySimulationBanner } from "./play-simulation-banner";
import { PlaySimulationControls } from "./play-simulation-controls";
import { PlayTopBar } from "./play-top-bar";
import { layUps, pinPoint } from "./shot-targets";
import { useCurrentHole, useLocalHole } from "./use-current-hole";
import { useHoleAnchors } from "./use-hole-anchors";
import { useHoleState } from "./use-hole-state";
import { useHoleTarget } from "./use-hole-target";
import { useLockScreenHole } from "./use-lock-screen-hole";
import { useNextTeeOffer } from "./use-next-tee-offer";
import { usePlayConditions, usePlaysLikeSetting } from "./use-play-conditions";
import { usePreview } from "./use-preview";
import { useRoundPins } from "./use-round-pins";
import { useShotMarking } from "./use-shot-marking";
import {
	SIMULATED_ACCURACY_M,
	useSimulatedPosition,
} from "./use-simulated-position";

export function PlayScreen() {
	useKeepAwake();
	const { t } = useI18n();
	// Writes (hole changes, marked shots) only ever start from the live round.
	// Until it arrives, the saved copy is drawn display-only, like offline.
	const live = useActiveRound();
	const displayed = useDisplayedActiveRound();
	const fromCopy = live === undefined && !!displayed;
	const active = live !== undefined ? live : displayed;
	const detail = useQuery(
		api.courses.get,
		active ? { courseId: active.round.courseId } : "skip",
	);
	const noteArgs = active ? { courseId: active.round.courseId } : "skip";
	const notes = useQuery(api.courses.holeNotes, noteArgs);
	const liveNotes = useLiveQuery(api.courses.holeNotes, noteArgs);
	const saveNote = useMutation(api.courses.saveHoleNote);
	const clubs = useQuery(api.clubs.list, { exact: true });
	const units = useUnits();
	const shots = useQuery(api.shots.mine);
	// Read from the first opening on: every hole change reruns this query.
	const [listed, setListed] = useState(false);
	const averages = useOptionalQuery(
		api.rounds.courseHoleAverages,
		active && listed ? { courseId: active.round.courseId } : "skip",
	);

	if (active === null) {
		return (
			<View style={styles.empty}>
				<NoActiveRound title={t.play.noRound} closeLabel={t.play.close} />
			</View>
		);
	}
	if (active === undefined || detail === undefined) return <PlayLoading />;
	return (
		<PlayHole
			key={`${fromCopy ? "copy" : "live"}:${active.round._id}`}
			active={active}
			offline={fromCopy}
			notes={liveNotes ?? notes}
			saveNote={
				!fromCopy && liveNotes
					? (holeNumber, text) =>
							saveNote({ courseId: active.round.courseId, holeNumber, text })
					: undefined
			}
			detail={detail}
			bag={learnedBag(effectiveBag(clubs ?? []), shots ?? [])}
			units={units}
			averages={averages}
			onListHoles={() => setListed(true)}
		/>
	);
}

/**
 * How the hole screen talks to the server. Live: the current hole and marked
 * shots are saved. Offline (the session gate's fallback, APP-146): the hole
 * moves on this phone only and nothing is written. Chosen once per mount, so
 * the hooks behind it never change between renders.
 */
const LIVE = { useHole: useCurrentHole, useMarking: useShotMarking };
const OFFLINE = { useHole: useLocalHole, useMarking: useNoShotMarking };

const NO_SHOTS: LatLng[] = [];

/** Offline: no shots to show and none to mark. */
function useNoShotMarking(_: Parameters<typeof useShotMarking>[0]) {
	return {
		holeShots: NO_SHOTS,
		pendingShot: null,
		marking: false,
		onMarkShot: async () => false,
		pickClub: (_club: string | undefined) => {},
	};
}

export function PlayHole({
	active,
	detail,
	bag,
	units,
	averages,
	notes,
	saveNote,
	onListHoles,
	offline = false,
}: {
	active: ActiveRound;
	detail: CourseDetail | null;
	bag: ReadonlyArray<Club>;
	units: Units;
	/** The owner's averages here; undefined while loading, and offline. */
	averages?: HoleAverages;
	notes?: HoleNote[];
	saveNote?: (holeNumber: number, text: string) => Promise<unknown>;
	/** The hole list opens: time to load `averages`. */
	onListHoles?: () => void;
	/** Drawn from the saved copy without a connection: display only. */
	offline?: boolean;
}) {
	const { t, locale } = useI18n();
	const outbox = useOptionalOutbox();
	const insets = useSafeAreaInsets();
	const router = useRouter();
	// "Deel live" needs the server: Play's own `offline` only means it renders
	// the saved copy, so signal lost after a good load hides the item too.
	const connection = useConvexConnectionState();
	const serverDown =
		connection.hasEverConnected && !connection.isWebSocketConnected;
	const endSimulation = useEndSimulation();
	const game = useGame();

	const { round, holes } = active;
	const simulated = round.simulated === true;
	const invitations = useLiveQuery(
		api.roundInvites.manage,
		offline || simulated || serverDown ? "skip" : { roundId: round._id },
	);
	const onPlayClosed = useRoundReminderOnPlay(active, !offline);
	const watched = useWatchPosition(!simulated);
	const [{ useHole, useMarking }] = useState(() => (offline ? OFFLINE : LIVE));
	const { currentIndex, holeIndex, goTo, play } = useHole(round);
	useTraceRound({
		roundId: round._id,
		courseId: round.courseId,
		courseName: active.course.name,
		hole: currentIndex,
		enabled: !simulated,
	});
	const meta = holes[holeIndex];
	const [draft, setDraft] = useState<NoteDraft | null>(null);
	const noteNumber = detail?.holes.find((h) => h.ref === meta?.ref)?.number;
	const canEdit = !!saveNote && !serverDown && outbox?.connected !== false;
	const notedRefs = new Set(
		detail?.holes
			.filter((h) => notes?.some((n) => n.holeNumber === h.number))
			.map((h) => h.ref),
	);
	const nextIndex = nextTeeHole(
		round.holeRefs.length,
		active.scores,
		currentIndex,
		round.startHoleIndex,
	);
	const { marker } = active.tee;
	const shown = useHoleAnchors(round.holeRefs, detail, holeIndex, marker);
	const current = useHoleAnchors(round.holeRefs, detail, currentIndex, marker);
	const next = useHoleAnchors(round.holeRefs, detail, nextIndex, marker);
	const { geometry, holeKey } = shown;
	const { pin, setPin } = useRoundPins(round._id, holeIndex);
	const anchors = useMemo(
		() =>
			shown.anchors && pin !== "center"
				? {
						...shown.anchors,
						green: pinPoint(shown.anchors, geometry?.holeLine, pin),
					}
				: shown.anchors,
		[shown.anchors, geometry, pin],
	);
	const sim = useSimulatedPosition({
		holeKey,
		anchors: shown.anchors,
		geometry,
		nextAnchors: next.anchors,
	});
	const gps = simulated
		? { position: sim.position, accuracyMeters: SIMULATED_ACCURACY_M }
		: watched;
	const preview = usePreview({
		currentIndex,
		holeIndex,
		position: watched.position,
		current,
		shown,
		enabled: !simulated,
		play,
	});
	const { fix, player } = playerPosition(
		preview ? null : gps.position,
		anchors,
		simulated,
	);
	const inPlay = playerPosition(gps.position, current.anchors, simulated);

	const numberOf = (index: number) => {
		const hole = holes[index];
		return hole ? holeLabel(hole.ref) : index + 1;
	};
	const holeNumber = numberOf(holeIndex);
	const lockedGps = useLockedGps();
	const [greenView, setGreenView] = useHoleState(holeKey, () => false);
	const { target, moved, setTarget, changePin, aimFrom, reset } = useHoleTarget(
		{
			holeKey,
			anchors,
			holeLine: geometry?.holeLine,
			player,
			fix,
			bag,
			greenView,
		},
	);
	const [cameraMoved, setCameraMoved] = useHoleState(holeKey, () => false);
	const [frame, setFrame] = useState(0);
	const { ringZoom, setRingZoom } = useRingZoom();
	const { playsLikeOn, setPlaysLikeOn } = usePlaysLikeSetting();
	const conditionsEnabled =
		playsLikeOn && !offline && outbox?.connected !== false;
	const currentConditions = usePlayConditions(
		conditionsHole(current),
		conditionsEnabled,
	);
	const browsing = holeIndex !== currentIndex;
	const previewConditions = usePlayConditions(
		browsing ? conditionsHole(shown) : null,
		conditionsEnabled,
	);
	const conditions = browsing ? previewConditions : currentConditions;
	// The lock screen and the watch follow the round, not what is browsed.
	useLockScreenHole({
		anchors: current.anchors,
		conditions: currentConditions,
		meta: holes[currentIndex],
		holeTitle: fmt(t.play.hole, { n: numberOf(currentIndex) }),
		courseName: active.course.name,
		score: scoreSoFar(holes, active.scores),
		units,
		position: gps.position,
		enabled: !simulated,
	});
	const hasConditions = !!(conditions.samples || conditions.wind);
	const [holesOpen, setHolesOpen] = useState(false);
	const { holeShots, pendingShot, marking, onMarkShot, pickClub } = useMarking({
		roundId: round._id,
		simulated,
		holeIndex,
		holeKey,
		fix,
		onMarked: aimFrom,
	});
	const { offerNext, dismissOffer } = useNextTeeOffer({
		position: gps.position,
		accuracyMeters: gps.accuracyMeters,
		anchors: current.anchors,
		nextAnchors: next.anchors,
		holeIndex: currentIndex,
	});

	useWatchDistances({
		roundId: round._id,
		holeIndex: currentIndex,
		anchors: current.anchors,
		fix: inPlay.fix,
		playsMeters:
			inPlay.fix && current.anchors
				? greenPlaysMeters(inPlay.fix, current.anchors, currentConditions)
				: null,
		onTee: offerNext && nextIndex !== null,
	});

	const { fontScale } = useWindowDimensions();
	const noteAction = holeNoteAction(
		noteNumber,
		holeNumber,
		notes,
		canEdit,
		setDraft,
	);
	const layout = playLayout(insets, {
		largeText: isLargeHudText(fontScale),
		// Keep the camera steady when notes load or connectivity changes.
		reminder: !!noteNumber,
		simulated,
		greenView,
	});

	const standing = game(round, holes, active.scores).capsule(holeIndex);
	// Also while a status hides it.
	useAnnounceChange(standing ?? "");
	const notice = invitations?.requests?.length
		? {
				kind: "game" as const,
				text: t.invite.requestNotice,
				spoken: t.invite.requestNotice,
			}
		: playNotice(
				{
					status: playStatus({
						preview,
						hasAnchors: !!anchors,
						located: fix !== null,
						hasFix: !!gps.position,
						accuracyMeters: gps.accuracyMeters,
						offline,
					}),
					standing,
					simulated,
					sync: outbox ? syncNotice(outbox, t.outbox, locale) : null,
				},
				t.play,
			);

	/** Simulation mode: stand somewhere else and aim from there. */
	function standAt(position: LatLng | null) {
		if (!position) return;
		sim.stopWalking();
		sim.moveTo(position);
		aimFrom(position);
	}

	/** Simulation mode: the shot goes exactly where it was aimed. */
	async function hit() {
		const landed = target;
		if (!landed) return;
		sim.stopWalking();
		if (await onMarkShot()) standAt(landed);
	}

	const aim =
		anchors && geometry && player && target
			? {
					anchors,
					geometry,
					player,
					target,
					legs: aimLegs(player, target, anchors.green, bag, units, conditions),
				}
			: null;

	const choices = useMemo(
		() =>
			player && anchors && geometry
				? layUps(player, anchors.green, geometry, units, bag)
				: [],
		[player, anchors, geometry, units, bag],
	);
	const tray = pendingShot ? (
		<PlayClubTray bag={bag} onPick={pickClub} />
	) : offerNext && nextIndex !== null ? (
		<PlayNextTeeOffer
			nextRef={round.holeRefs[nextIndex] ?? ""}
			unscoredRef={
				!offline && nextTeeAction(active.scores, currentIndex) === "score"
					? (round.holeRefs[currentIndex] ?? null)
					: null
			}
			onDismiss={dismissOffer}
			onGo={() => play(nextIndex)}
			onScore={() =>
				router.push({
					pathname: "/score",
					params: { hole: String(currentIndex) },
				})
			}
		/>
	) : null;

	return (
		<View style={styles.root}>
			<StatusBar style="light" />
			{aim ? (
				<PlayHoleView
					geometry={aim.geometry}
					tee={aim.anchors.tee}
					green={aim.anchors.green}
					greenRing={aim.anchors.greenRing}
					home={defaultTarget(
						aim.anchors.tee,
						aim.anchors.green,
						bag,
						aim.geometry.holeLine,
					)}
					player={aim.player}
					start={
						fix
							? {
									kind: "player",
									accuracyMeters: weakAccuracy(gps.accuracyMeters),
								}
							: { kind: "tee", color: marker ?? "" }
					}
					target={aim.target}
					onTargetChange={setTarget}
					onTap={simulated && sim.moving ? standAt : setTarget}
					legs={aim.legs}
					ringZoom={ringZoom}
					greenView={greenView}
					frame={frame}
					onCameraMoved={setCameraMoved}
					shots={holeShots}
					insets={layout.frame}
					cover={layout.cover}
					creditBottom={layout.creditBottom}
					weatherCredit={hasConditions}
				/>
			) : (
				<PlayNoMap
					top={Math.max(
						layout.top + hudLayout.noMapTop,
						layout.cover.top + hudLayout.gap,
					)}
					scorecard={detail ? isScorecardCourse(detail.course) : false}
				/>
			)}
			{draft ? (
				<HoleNoteSheet
					draft={draft}
					save={canEdit ? saveNote : undefined}
					onClose={() => setDraft(null)}
				/>
			) : null}
			<PlayTopBar
				note={noteAction}
				top={layout.top}
				holeNumber={holeNumber}
				meta={meta}
				holeIndex={holeIndex}
				holeCount={round.holeRefs.length}
				units={units}
				onGoTo={goTo}
				onOpenHoles={() => {
					onListHoles?.();
					setHolesOpen(true);
				}}
				targets={
					aim && shown.anchors
						? {
								pin,
								onPin: (choice) => {
									setPin(choice);
									if (shown.anchors)
										changePin(
											pinPoint(shown.anchors, geometry?.holeLine, choice),
										);
									setFrame((n) => n + 1);
								},
								layUps: choices,
								onLayUp: ({ at }) => {
									setGreenView(false);
									setTarget(at);
									setFrame((n) => n + 1);
								},
							}
						: undefined
				}
				ringZoom={ringZoom}
				onRingZoom={setRingZoom}
				playsLike={{ on: playsLikeOn, setOn: setPlaysLikeOn }}
				wind={
					anchors
						? windDisplay(
								conditions.wind,
								bearingDegrees(anchors.tee, anchors.green),
								units,
							)
						: null
				}
				lockedGps={simulated ? undefined : lockedGps}
				notice={notice}
				offline={offline}
				onClosed={onPlayClosed}
				onInvite={
					simulated || serverDown
						? undefined
						: () =>
								router.push({
									pathname: "/round-invite",
									params: { roundId: active.round._id },
								})
				}
				onShareLive={
					simulated || serverDown
						? undefined
						: () =>
								router.push({
									pathname: "/live-share",
									params: {
										roundId: active.round._id,
										course: active.course.name,
									},
								})
				}
			/>
			{simulated ? (
				<PlaySimulationBanner
					top={layout.top + hudLayout.bannerTop}
					onExit={() => {
						endSimulation("paused");
						router.back();
					}}
				/>
			) : null}
			{noteAction ? (
				<HoleReminder
					top={layout.reminderTop}
					left={aim && !greenView ? layout.besideRail : hudLayout.gutter}
					text={noteAction.text}
					onPress={noteAction.open}
				/>
			) : null}
			{aim && !greenView ? (
				<PlayRail
					{...layout.rail}
					anchors={shown.anchors ?? aim.anchors}
					pin={pin === "center" ? undefined : aim.anchors.green}
					geometry={aim.geometry}
					player={aim.player}
					target={aim.target}
					units={units}
					onAim={setTarget}
				/>
			) : null}
			{aim ? (
				<PlayMapAccess
					top={layout.cover.top + hudLayout.gap}
					bottom={layout.rail.bottom}
					left={layout.besideRail}
					legs={aim.legs}
					units={units}
					onStep={(meters) =>
						setTarget(
							stepAlongPlay(
								aim.target,
								aim.player,
								aim.anchors.green,
								aim.geometry.holeLine,
								meters,
							),
						)
					}
				/>
			) : null}
			<View
				style={[
					styles.aboveBar,
					{ bottom: tray ? layout.trayBottom : layout.frame.bottom },
				]}
				pointerEvents="box-none"
			>
				{moved || cameraMoved ? (
					<View style={styles.reset}>
						<PlayResetTarget
							onPress={() => {
								reset();
								setFrame((n) => n + 1);
							}}
						/>
					</View>
				) : null}
				{tray}
			</View>
			{simulated ? (
				<PlaySimulationControls
					bottom={layout.barBottom + hudLayout.trayBottom}
					hasNextTee={sim.nextTee !== null}
					walking={sim.walking}
					moving={sim.moving}
					busy={marking || !!pendingShot}
					onTee={() => standAt(sim.spot("tee"))}
					onApproach={() => standAt(sim.spot("approach"))}
					onGreen={() => standAt(sim.spot("green"))}
					onNextTee={() => standAt(sim.nextTee)}
					onToggleMove={() => sim.setMoving((on) => !on)}
					onToggleWalk={sim.toggleWalking}
					onHit={() => void hit()}
				/>
			) : null}
			<PlayBottomBar
				bottom={layout.barBottom}
				holeIndex={holeIndex}
				holeNumber={holeNumber}
				score={pillScore(active.scores, holeIndex)}
				hasAnchors={!!anchors}
				greenView={greenView}
				onToggleGreenView={() => setGreenView((v) => !v)}
				marking={marking}
				onMarkShot={() => void onMarkShot()}
				onBackToCurrent={
					preview
						? {
								hole: numberOf(currentIndex),
								onPress: () => goTo(currentIndex),
							}
						: null
				}
				offline={offline}
			/>
			<HoleListSheet
				notedRefs={notedRefs}
				visible={holesOpen}
				active={active}
				detail={detail}
				averages={averages}
				units={units}
				currentIndex={currentIndex}
				onPick={(index) => {
					if (index !== holeIndex) goTo(index);
					setHolesOpen(false);
				}}
				onClose={() => setHolesOpen(false)}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: course.rough },
	aboveBar: {
		position: "absolute",
		left: hudLayout.gutter,
		right: hudLayout.gutter,
		gap: hudLayout.gap,
	},
	reset: { alignSelf: "flex-end" },
	empty: {
		flex: 1,
		backgroundColor: course.rough,
		alignItems: "center",
		justifyContent: "center",
		padding: spacing.lg,
	},
});

function conditionsHole({
	anchors,
	geometry,
	holeKey,
}: ReturnType<typeof useHoleAnchors>) {
	return anchors && geometry
		? {
				key: holeKey,
				holeLine: geometry.holeLine ?? [anchors.tee, anchors.green],
				green: anchors.green,
			}
		: null;
}
