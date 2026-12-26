import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet } from "react-native";
import { useI18n } from "../../../i18n";
import { course, spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout } from "../hud/hud-layout";
import { hudStyles, hudTextCap } from "../hud/hud-styles";
import type { HoleNote } from "../offline/offline-round";
import type { NoteDraft } from "./hole-note-sheet";

/** A tee or a back-nine start changes the display order, never the course hole. */
export function holeNoteAction(
	holeNumber: number | undefined,
	label: NoteDraft["label"],
	notes: readonly HoleNote[] | undefined,
	editable: boolean,
	show: (draft: NoteDraft) => void,
) {
	if (!holeNumber) return undefined;
	const note = notes?.find((n) => n.holeNumber === holeNumber);
	if (!note && !editable) return undefined;
	return {
		exists: !!note,
		editable,
		text: note?.text,
		open: () =>
			show({ holeNumber, label, text: note?.text ?? "", readOnly: !editable }),
	};
}

export function HoleReminder({
	top,
	left,
	text,
	onPress,
}: {
	top: number;
	left: number;
	text?: string;
	onPress: () => void;
}) {
	const { t } = useI18n();
	const copy = t.play.note;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={text ? `${copy.label}. ${text}` : copy.add}
			accessibilityHint={text ? copy.view : undefined}
			onPress={onPress}
			style={({ pressed }) => [
				styles.position,
				{ top, left },
				pressed && hudStyles.pressed,
			]}
		>
			<HudGlass style={styles.row} capsule={false}>
				<SymbolView
					name={{
						ios: text ? "note.text" : "square.and.pencil",
						android: text ? "description" : "edit",
					}}
					size={18}
					tintColor={course.hudText}
				/>
				<AppText
					variant="footnote"
					style={[styles.text, hudStyles.onHud]}
					maxFontSizeMultiplier={hudTextCap.chip}
					numberOfLines={2}
					ellipsizeMode="tail"
				>
					{text?.replace(/\s+/g, " ").trim() || copy.add}
				</AppText>
				{text ? (
					<SymbolView
						name={{ ios: "chevron.right", android: "chevron_right" }}
						size={16}
						tintColor={course.hudText}
					/>
				) : null}
			</HudGlass>
		</Pressable>
	);
}
const styles = StyleSheet.create({
	position: { position: "absolute", right: hudLayout.gutter },
	row: {
		height: hudLayout.reminderHeight,
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: spacing.md,
		gap: spacing.sm,
	},
	text: { flex: 1 },
});
