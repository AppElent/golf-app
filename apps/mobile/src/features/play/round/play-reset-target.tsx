import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { course } from "../../../theme";
import { HudButton } from "../hud/hud-button";

/** Ring and camera back to where this view starts. */
export function PlayResetTarget({ onPress }: { onPress: () => void }) {
	const { t } = useI18n();
	return (
		<HudButton
			testID="target-reset"
			symbol={{ ios: "arrow.counterclockwise", android: "replay" }}
			label={t.play.targetReset}
			tint={course.target}
			onPress={() => {
				haptics.selectionChanged();
				onPress();
			}}
		/>
	);
}
