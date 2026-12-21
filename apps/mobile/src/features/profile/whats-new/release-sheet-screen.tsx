import { runningRelease } from "@fairway/core/whats-new";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { metrics, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { InsetSection } from "../../../ui/inset-section";
import { NavHeader } from "../../../ui/nav-header";
import { ReleaseBody } from "./release-view";
import { phoneReader, useWhatsNew } from "./use-whats-new";

/** The sheet after an update: the release this phone now runs. */
export function ReleaseSheetScreen() {
	const { t } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const state = useWhatsNew();
	const release =
		state.status === "ready" ? runningRelease(state.feed, phoneReader()) : null;
	const close = () => router.back();

	return (
		<>
			<NavHeader
				title={
					release?.version
						? fmt(t.whatsNew.noticeTitle, { version: release.version })
						: t.whatsNew.title
				}
				right={{ label: t.common.done, onPress: close }}
			/>
			<ScrollView
				style={styles.scroll}
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				{release ? (
					<InsetSection>
						<ReleaseBody release={release} />
					</InsetSection>
				) : null}
				<GhostButton
					label={t.whatsNew.allReleases}
					onPress={() => {
						close();
						router.push("/profile/whats-new");
					}}
				/>
			</ScrollView>
		</>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		scroll: { flex: 1, backgroundColor: colors.bg },
		content: {
			paddingHorizontal: metrics.screenGutter,
			paddingTop: spacing.md,
			paddingBottom: spacing.xxl,
			gap: spacing.lg,
		},
	});
