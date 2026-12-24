/**
 * The aim drawn over either canvas: the line, the flag, where you stand, the
 * target ring and the distance on each leg. Plain views, so a drag moves them
 * without redrawing the map.
 */
import type { LatLng } from "@fairway/core/geo";
import type { Point, Projector } from "@fairway/core/hole-projection";
import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { course } from "../../../theme";
import { AppText } from "../../../ui/text";
import { isLargeHudText } from "../hud/hud-layout";
import { hudTextCap } from "../hud/hud-styles";
import { type AimArea, legLabelPosition, RING_RADIUS } from "./aim-layout";
import type { HoleCanvasProps, StartMarker } from "./hole-canvas-props";

/** The ring, edge to edge. */
export const RING_SIZE = 2 * RING_RADIUS;
const RING_BORDER = 3;
const LINE_WIDTH = 2.5;
const FINGER_SIZE = 44;
const DASH = { on: 3, off: 4 };
const HALO_RADIUS = 20;

export function AimOverlay({
	projector,
	area,
	player,
	start,
	green,
	target,
	legs,
	finger,
	lens,
}: Pick<HoleCanvasProps, "player" | "start" | "green" | "target" | "legs"> & {
	projector: Projector;
	area: AimArea;
	finger: Point | null;
	/** The map inside the ring. */
	lens: ReactNode;
}) {
	const { fontScale } = useWindowDimensions();
	const at = (p: LatLng) => projector.project(p);
	const from = at(player);
	const ring = at(target);
	const flag = at(green);
	const label = { ring, area, largeText: isLargeHudText(fontScale) };
	return (
		<View style={StyleSheet.absoluteFill} pointerEvents="none">
			<Segment from={from} to={ring} />
			{legs.toGreen === null ? null : <Segment from={ring} to={flag} />}
			<View style={[styles.flag, centred(flag, FLAG)]} />
			<Start at={from} marker={start} pointsPerMeter={projector.scale} />
			<View style={[styles.ringShadow, centred(ring, RING_SIZE)]}>
				<View style={styles.ring}>{lens}</View>
				<View style={styles.ringDot} />
			</View>
			<LegLabel
				position={legLabelPosition({
					...label,
					end: from,
					withClub: true,
					playsLine: legs.playsLike !== null,
				})}
				distance={legs.toTarget}
				club={legs.club}
				playsLike={legs.playsLike}
			/>
			{legs.toGreen === null ? null : (
				<LegLabel
					position={legLabelPosition({ ...label, end: flag, withClub: false })}
					distance={legs.toGreen}
					club={null}
					playsLike={null}
				/>
			)}
			{finger ? <Finger at={finger} ring={ring} /> : null}
		</View>
	);
}

const centred = ({ x, y }: Point, size: number) => ({
	left: x - size / 2,
	top: y - size / 2,
});

/** A straight line as a thin rotated view. */
function Segment({ from, to }: { from: Point; to: Point }) {
	return (
		<View
			style={[styles.line, along(from, to, LINE_WIDTH)]}
			testID="target-line"
		/>
	);
}

function along(from: Point, to: Point, width: number) {
	const length = Math.hypot(to.x - from.x, to.y - from.y);
	return {
		width: length,
		left: (from.x + to.x - length) / 2,
		top: (from.y + to.y - width) / 2,
		transform: [{ rotate: `${Math.atan2(to.y - from.y, to.x - from.x)}rad` }],
	};
}

function Start({
	at,
	marker,
	pointsPerMeter,
}: {
	at: Point;
	marker: StartMarker;
	pointsPerMeter: number;
}) {
	if (marker.kind === "tee") {
		return (
			<View
				testID="tee-marker"
				style={[
					styles.tee,
					centred(at, TEE),
					{ backgroundColor: course.teeMarker[marker.color] ?? course.tee },
				]}
			/>
		);
	}
	const weak = marker.accuracyMeters !== null;
	const halo =
		2 * Math.max(HALO_RADIUS, (marker.accuracyMeters ?? 0) * pointsPerMeter);
	return (
		<>
			<View
				style={[
					styles.halo,
					weak && styles.haloWeak,
					centred(at, halo),
					{ width: halo, height: halo, borderRadius: halo / 2 },
				]}
			/>
			<View testID="player" style={[styles.player, centred(at, PLAYER)]} />
		</>
	);
}

function LegLabel({
	position,
	distance,
	club,
	playsLike,
}: {
	position: Point;
	distance: string;
	club: string | null;
	/** "speelt 168" under the distance (APP-237). */
	playsLike: string | null;
}) {
	const { t } = useI18n();
	return (
		<View style={[styles.label, { left: position.x, top: position.y }]}>
			<AppText
				variant="row"
				numberOfLines={1}
				maxFontSizeMultiplier={hudTextCap.leg}
				style={styles.labelText}
			>
				{distance}
				{club ? (
					<AppText
						variant="row"
						style={styles.labelClub}
					>{` · ${club}`}</AppText>
				) : null}
			</AppText>
			{playsLike ? (
				<AppText
					variant="caption"
					numberOfLines={1}
					maxFontSizeMultiplier={hudTextCap.leg}
					style={styles.labelPlays}
				>
					{fmt(t.play.playsLike, { d: playsLike })}
				</AppText>
			) : null}
		</View>
	);
}

/** Marks the finger and ties it to the ring that rides above it. */
function Finger({ at, ring }: { at: Point; ring: Point }) {
	const edge = { x: ring.x, y: ring.y + RING_SIZE / 2 };
	const length = Math.hypot(at.x - edge.x, at.y - edge.y);
	const dashes = Math.ceil(length / (DASH.on + DASH.off));
	return (
		<>
			<View style={[styles.stem, along(at, edge, styles.stem.height)]}>
				{Array.from({ length: dashes }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: identical dashes
					<View key={i} style={styles.dash} />
				))}
			</View>
			<View style={[styles.finger, centred(at, FINGER_SIZE)]} />
		</>
	);
}

/** Outer sizes, borders included. */
const FLAG = 14;
const TEE = 16;
const PLAYER = 18;
const DOT = 9;

const circle = (size: number) =>
	({
		position: "absolute",
		width: size,
		height: size,
		borderRadius: size / 2,
	}) as const;

const styles = StyleSheet.create({
	line: {
		position: "absolute",
		height: LINE_WIDTH,
		borderRadius: LINE_WIDTH / 2,
		backgroundColor: course.targetLine,
	},
	flag: {
		...circle(FLAG),
		backgroundColor: course.flag,
		borderWidth: 2,
		borderColor: course.distanceText,
	},
	tee: {
		...circle(TEE),
		borderWidth: 2,
		borderColor: course.onTarget,
	},
	halo: { position: "absolute", backgroundColor: course.playerHalo },
	haloWeak: { borderWidth: 1.5, borderColor: course.playerHaloEdge },
	player: {
		...circle(PLAYER),
		backgroundColor: course.player,
		borderWidth: 3,
		borderColor: course.distanceText,
	},
	ringShadow: { ...circle(RING_SIZE), boxShadow: course.targetShadow },
	ring: {
		width: RING_SIZE,
		height: RING_SIZE,
		borderRadius: RING_SIZE / 2,
		borderWidth: RING_BORDER,
		borderColor: course.target,
		backgroundColor: course.rough,
		overflow: "hidden",
	},
	ringDot: {
		...circle(DOT),
		left: (RING_SIZE - DOT) / 2,
		top: (RING_SIZE - DOT) / 2,
		backgroundColor: course.target,
		borderWidth: 1.5,
		borderColor: course.labelFill,
	},
	label: {
		position: "absolute",
		paddingHorizontal: 9,
		paddingVertical: 3,
		borderRadius: 8,
		backgroundColor: course.labelFill,
	},
	labelText: {
		color: course.distanceText,
		fontWeight: "800",
		fontVariant: ["tabular-nums"],
	},
	labelClub: { color: course.labelClub },
	labelPlays: {
		color: course.target,
		fontWeight: "700",
		fontVariant: ["tabular-nums"],
	},
	stem: {
		position: "absolute",
		height: 1.5,
		flexDirection: "row",
		gap: DASH.off,
		overflow: "hidden",
	},
	dash: { width: DASH.on, height: 1.5, backgroundColor: course.fingerEdge },
	finger: {
		...circle(FINGER_SIZE),
		backgroundColor: course.fingerFill,
		borderWidth: 1.5,
		borderColor: course.fingerEdge,
	},
});
