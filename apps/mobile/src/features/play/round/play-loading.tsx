import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "../../../i18n";
import { course, spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudButton } from "../hud/hud-button";
import { hudLayout, hudTopEdge } from "../hud/hud-layout";

/** Until the round arrives: the way out, and what is happening. */
export function PlayLoading() {
	const { t } = useI18n();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	return (
		<View style={styles.screen}>
			<StatusBar style="light" />
			<View style={[styles.close, { top: hudTopEdge(insets) }]}>
				<HudButton
					symbol={{ ios: "xmark", android: "close" }}
					label={t.play.close}
					onPress={() => router.back()}
				/>
			</View>
			<ActivityIndicator color={course.hudText} />
			<AppText variant="row" role="status" style={styles.text}>
				{t.play.loading}
			</AppText>
		</View>
	);
}

const styles = StyleSheet.create({
	screen: {
		flex: 1,
		backgroundColor: course.rough,
		alignItems: "center",
		justifyContent: "center",
		gap: spacing.md,
	},
	close: { position: "absolute", left: hudLayout.gutter },
	text: { color: course.hudTextMuted, fontWeight: "500" },
});
