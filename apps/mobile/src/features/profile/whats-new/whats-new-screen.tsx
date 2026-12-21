import {
	listedReleases,
	runningRelease,
	WHATS_NEW_PAGE,
} from "@fairway/core/whats-new";
import { ScrollView, StyleSheet } from "react-native";
import { useI18n } from "../../../i18n";
import { metrics, spacing } from "../../../theme";
import { EmptyState } from "../../../ui/empty-state";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { SkeletonCard } from "../../../ui/skeleton";
import { openInBrowser } from "../open-in-browser";
import { ReleaseSection } from "./release-view";
import { phoneReader, useWhatsNew } from "./use-whats-new";

/** Every release the feed lists for this phone, newest first (APP-1955). */
export function WhatsNewScreen() {
	const { t, locale } = useI18n();
	const state = useWhatsNew();
	const openPage = (url: string) =>
		void openInBrowser(url, {
			title: t.whatsNew.title,
			message: t.profile.browserFailed,
		});

	if (state.status === "loading") {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<SkeletonCard lines={4} />
				<SkeletonCard lines={3} />
			</ScrollView>
		);
	}

	if (state.status === "failed") {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<EmptyState
					title={t.whatsNew.unavailableTitle}
					body={t.whatsNew.unavailable}
					action={{
						label: t.whatsNew.open,
						onPress: () => openPage(WHATS_NEW_PAGE[locale]),
					}}
				/>
			</ScrollView>
		);
	}

	const { feed } = state;
	const running = runningRelease(feed, phoneReader());
	const releases = listedReleases(feed, phoneReader());
	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			{releases.length === 0 ? <EmptyState body={t.whatsNew.empty} /> : null}
			{releases.map((release) => (
				<ReleaseSection
					key={release.id}
					release={release}
					current={release === running}
				/>
			))}
			<InsetList>
				<InsetRow
					leading={{ symbol: "safari" }}
					title={t.whatsNew.everything}
					external
					accessibilityHint={t.profile.opensInBrowser}
					onPress={() => openPage(feed.page[locale])}
				/>
			</InsetList>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingTop: spacing.sm,
		paddingBottom: spacing.xxl,
		gap: spacing.lg,
	},
});
