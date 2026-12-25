import { type MenuAction, MenuView } from "@expo/ui/community/menu";
import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { course } from "../../../theme";
import { HudGlass } from "./hud-glass";
import { hudLayout } from "./hud-layout";

type Symbol = ComponentProps<typeof SymbolView>["name"];

export interface HudMenuAction {
	id: string;
	title: string;
	/** SF Symbol, iOS only. */
	image?: MenuAction["image"];
	/** One of a set to choose from: the chosen one gets a checkmark. */
	selected?: boolean;
	onPress?: () => void;
	/** Opens these instead of acting itself. */
	submenu?: readonly HudMenuAction[];
}

const toNative = (action: HudMenuAction): MenuAction => ({
	id: action.id,
	title: action.title,
	image: action.image,
	...(action.selected === undefined
		? {}
		: { state: action.selected ? "on" : "off" }),
	...(action.submenu ? { subactions: action.submenu.map(toNative) } : {}),
});

/** A HUD button that opens a native menu. */
export function HudMenuButton({
	hasNote,
	symbol,
	label,
	actions,
}: {
	hasNote?: boolean;
	symbol: Symbol;
	label: string;
	actions: readonly HudMenuAction[];
}) {
	const all = actions.flatMap((action) => [action, ...(action.submenu ?? [])]);
	return (
		<HudGlass style={styles.button}>
			<MenuView
				style={styles.button}
				actions={actions.map(toNative)}
				onPressAction={({ nativeEvent }) =>
					all.find((action) => action.id === nativeEvent.event)?.onPress?.()
				}
			>
				<View
					accessible
					accessibilityRole="button"
					accessibilityLabel={label}
					style={[styles.button, styles.trigger]}
				>
					<SymbolView name={symbol} size={20} tintColor={course.hudText} />
				</View>
			</MenuView>
			{hasNote ? (
				<View
					pointerEvents="none"
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
					style={styles.note}
				>
					<SymbolView
						name={{ ios: "note.text", android: "description" }}
						size={17}
						tintColor={course.holeMask}
					/>
				</View>
			) : null}
		</HudGlass>
	);
}

const SIZE = hudLayout.button;
const styles = StyleSheet.create({
	button: { width: SIZE, height: SIZE },
	note: {
		position: "absolute",
		right: -6,
		bottom: -4,
		width: 24,
		height: 24,
		borderRadius: 12,
		backgroundColor: course.hudText,
		borderColor: course.hudFill,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	trigger: {
		alignItems: "center",
		justifyContent: "center",
	},
});
