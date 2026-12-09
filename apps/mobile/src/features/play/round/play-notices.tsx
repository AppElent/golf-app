import { StyleSheet, useWindowDimensions, View } from "react-native";
import { spacing } from "../../../theme";
import { hudLayout, isLargeHudText } from "../hud/hud-layout";
import { PlayGameCapsule } from "./play-game-capsule";
import type { PlayStatus } from "./play-model";
import { PlayResetTarget } from "./play-reset-target";
import { PlayStatusChip } from "./play-status-chip";

/** Under the top bar, one below the other: game standing, status, reset. */
export function PlayNotices({
	top,
	gameStanding,
	status,
	onReset,
}: {
	top: number;
	gameStanding: string | null;
	status: PlayStatus | null;
	/** Null when there is nothing to reset. */
	onReset: (() => void) | null;
}) {
	const { fontScale } = useWindowDimensions();
	return (
		<View style={[styles.column, { top }]} pointerEvents="box-none">
			{gameStanding ? (
				<View style={styles.besideRail}>
					<PlayGameCapsule text={gameStanding} />
				</View>
			) : null}
			{status ? (
				<View style={styles.besideRail}>
					<PlayStatusChip status={status} />
				</View>
			) : null}
			{onReset ? (
				<View
					// Centred on the screen it would run into a wider rail.
					style={isLargeHudText(fontScale) ? styles.besideRail : styles.centred}
					pointerEvents="box-none"
				>
					<PlayResetTarget onPress={onReset} />
				</View>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	column: { position: "absolute", left: 0, right: 0, gap: spacing.md },
	besideRail: {
		marginLeft: hudLayout.besideRail,
		marginRight: hudLayout.railLeft,
		alignItems: "center",
	},
	centred: { alignItems: "center" },
});
