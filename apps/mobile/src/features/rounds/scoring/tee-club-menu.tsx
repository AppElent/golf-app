import { type MenuAction, MenuView } from "@expo/ui/community/menu";
import { Host, RNHostView, Menu as SwiftMenu, Toggle } from "@expo/ui/swift-ui";
import {
	accessibilityLabel,
	accessibilityValue,
} from "@expo/ui/swift-ui/modifiers";
import { useState } from "react";
import { Platform, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { metrics, radius, spacing, useTokens } from "../../../theme";
import { AppText } from "../../../ui/text";
import { CIRCLE_FONT_SCALE } from "./round-button";
import { type TeeClubChoice, teeClubChoices } from "./score-model";

const NONE = "none";
const CLUB = "club:";

/**
 * The owner's club off the tee: a native menu of the bag and No club, the
 * current one checked (APP-1320, `designs/rounds/tee-club_round1.md`), labelled
 * "Tee club" in the pill (APP-2345). Picking changes the draft only; closing the
 * menu keeps it.
 */
export function TeeClubMenu({
	club,
	clubId,
	bag,
	onChange,
}: {
	club: string | null;
	/** The bag club `club` is, when known: two clubs may share a name. */
	clubId: string | null;
	bag: readonly TeeClubChoice[];
	onChange: (club: TeeClubChoice | null) => void;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	const [expanded, setExpanded] = useState(false);
	const ios = Platform.OS === "ios";
	const value = club ?? t.score.noClub;
	const choices = teeClubChoices(bag, club, clubId);
	// By bag id: two clubs of one name are still two choices, and a bag
	// changing under an open menu keeps each choice (APP-2344).
	const keyOf = (choice: TeeClubChoice) =>
		`${CLUB}${choice._id ?? `name:${choice.name}`}`;
	const actions: MenuAction[] = [
		...choices.map((choice) => ({
			id: keyOf(choice),
			title: choice.name,
			state: (choice.checked ? "on" : "off") as "on" | "off",
		})),
		{
			id: NONE,
			title: t.score.noClub,
			state: club === null ? ("on" as const) : ("off" as const),
		},
	];
	const choose = (id: string) => {
		haptics.selectionChanged();
		const choice = choices.find((c) => keyOf(c) === id);
		onChange(choice ? { name: choice.name, _id: choice._id } : null);
	};
	const pill = (
		<View
			// On iOS the SwiftUI menu is the button VoiceOver reads; this is only its look.
			{...(ios
				? {
						accessibilityElementsHidden: true,
						importantForAccessibility: "no-hide-descendants" as const,
					}
				: {
						accessible: true,
						accessibilityRole: "button" as const,
						accessibilityState: { expanded },
						accessibilityLabel: `${t.score.teeClub}: ${value}`,
					})}
			style={{
				minHeight: metrics.hitTarget,
				maxWidth: "100%",
				borderRadius: radius.pill,
				paddingHorizontal: spacing.sm,
				flexDirection: "row",
				alignItems: "center",
				gap: spacing.xs,
				backgroundColor: colors.surface2,
			}}
		>
			{/* Says what the pill records (APP-2345). Capped like the chevron so
			    the largest text squeezes the club, never this label. */}
			<AppText
				variant="label"
				numberOfLines={1}
				maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
				style={{ color: colors.text }}
			>
				{t.score.teeClub}
			</AppText>
			<AppText
				variant="label"
				// At the largest text it wraps beside the label instead of clipping.
				numberOfLines={2}
				style={{ color: colors.accent, fontWeight: "600", flexShrink: 1 }}
			>
				{value}
			</AppText>
			<AppText
				variant="label"
				maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
				style={{ color: colors.accent }}
			>
				⌄
			</AppText>
		</View>
	);
	if (ios)
		// As the Stats filters: `MenuView` leaves the SwiftUI button unnamed
		// (APP-1788), so the menu takes the label and value itself.
		return (
			<Host ignoreSafeArea="all">
				<SwiftMenu
					label={
						<RNHostView matchContents boundedByHost>
							{pill}
						</RNHostView>
					}
					modifiers={[
						accessibilityLabel(t.score.teeClub),
						accessibilityValue(value),
					]}
				>
					{actions.map((action) => (
						<Toggle
							key={action.id}
							label={action.title}
							isOn={action.state === "on"}
							onIsOnChange={() => choose(action.id ?? NONE)}
						/>
					))}
				</SwiftMenu>
			</Host>
		);
	return (
		<MenuView
			actions={actions}
			onOpenMenu={() => setExpanded(true)}
			onCloseMenu={() => setExpanded(false)}
			onPressAction={({ nativeEvent }) => choose(nativeEvent.event)}
		>
			{pill}
		</MenuView>
	);
}
