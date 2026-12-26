/**
 * The tab bar: real UITabBar (Liquid Glass on iOS 26) / BottomNavigationView.
 * Play is not a tab — it is a full-screen route over the tabs, reached from
 * Home.
 *
 * Colours are `chrome` (UIKit-resolved dynamic colours) on iOS: the glass
 * picks its own trait from the content under it, so a static colour can end
 * up on the wrong background.
 *
 * Each tab states its accessibility label: iOS keeps the first one it makes
 * from the title, so VoiceOver would stay in the old language after a change.
 */
import { useSegments } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { Platform } from "react-native";
import { useI18n } from "../../../src/i18n";
import { chrome, useTokens } from "../../../src/theme";

export default function TabsLayout() {
	const colors = useTokens();
	const segments = useSegments();
	// On round detail the minimized iOS tab floats over the back-nine names.
	const onCard =
		segments.at(-2) === "rounds" && segments.at(-1) === "[roundId]";
	const tabColors = Platform.OS === "ios" ? chrome : colors;
	const { t } = useI18n();

	return (
		<NativeTabs
			backgroundColor={Platform.OS === "ios" ? undefined : colors.surface}
			hidden={Platform.OS === "ios" && onCard}
			minimizeBehavior="onScrollDown"
			tintColor={tabColors.accentInk}
			iconColor={{
				default: tabColors.textMuted,
				selected: tabColors.accentInk,
			}}
			labelStyle={{
				default: { color: tabColors.textMuted },
				selected: { color: tabColors.accentInk },
			}}
		>
			<NativeTabs.Trigger name="(home)" accessibilityLabel={t.tabs.home}>
				<NativeTabs.Trigger.Label>{t.tabs.home}</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon sf="flag.fill" md="golf_course" />
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="rounds" accessibilityLabel={t.tabs.rounds}>
				<NativeTabs.Trigger.Label>{t.tabs.rounds}</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon sf="list.bullet.rectangle" md="list_alt" />
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="stats" accessibilityLabel={t.tabs.stats}>
				<NativeTabs.Trigger.Label>{t.tabs.stats}</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon sf="chart.xyaxis.line" md="insights" />
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="profile" accessibilityLabel={t.tabs.profile}>
				<NativeTabs.Trigger.Label>{t.tabs.profile}</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon sf="person.crop.circle" md="person" />
			</NativeTabs.Trigger>
		</NativeTabs>
	);
}
