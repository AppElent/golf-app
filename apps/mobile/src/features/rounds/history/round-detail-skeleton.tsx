import { StyleSheet, View } from "react-native";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { SkeletonBlock } from "../../../ui/skeleton";

/** The round detail while it loads: its heading, score card and scorecard. */
export function RoundDetailSkeleton() {
	const styles = useThemedStyles(createStyles);
	return (
		<>
			<View style={styles.heading}>
				<SkeletonBlock width="55%" height={18} />
				<SkeletonBlock width="80%" height={14} />
			</View>
			<View style={styles.card}>
				<View style={styles.figures}>
					{[48, 56].map((label) => (
						<View key={label} style={styles.figure}>
							<SkeletonBlock width={80} height={44} />
							<SkeletonBlock width={label} height={13} />
						</View>
					))}
				</View>
				<View style={styles.stats}>
					{[0, 1].map((row) => (
						<View key={row} style={styles.statRow}>
							{[0, 1, 2].map((column) => (
								<View key={column} style={styles.stat}>
									<SkeletonBlock width={48} height={16} />
									<SkeletonBlock width={64} height={11} />
								</View>
							))}
						</View>
					))}
				</View>
			</View>
			<View style={styles.card}>
				<SkeletonBlock width="40%" height={13} />
				<SkeletonBlock height={102} />
				<SkeletonBlock height={102} />
				<SkeletonBlock height={40} />
				<SkeletonBlock width="70%" height={14} />
				<SkeletonBlock width="60%" height={14} />
			</View>
		</>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		heading: { gap: spacing.sm },
		card: {
			gap: spacing.md,
			padding: spacing.md,
			backgroundColor: colors.surface,
			borderRadius: radius.contentCard,
			borderCurve: "continuous",
		},
		figures: { flexDirection: "row", gap: spacing.md },
		figure: { flex: 1, gap: 10 },
		stats: {
			gap: 14,
			paddingTop: 14,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		statRow: { flexDirection: "row", gap: 12 },
		stat: { flex: 1, gap: spacing.sm },
	});
