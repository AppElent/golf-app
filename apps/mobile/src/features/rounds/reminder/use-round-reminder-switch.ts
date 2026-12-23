import { useState } from "react";
import { Linking } from "react-native";
import { useI18n } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import { useToast } from "../../../ui/toast";
import {
	requestReminderPermission,
	setRemindersOn,
	useReminderPermission,
	useRemindersOn,
} from "./round-reminder";

export type RoundReminderSwitch = {
	on: boolean;
	setOn: (on: boolean) => void;
};

/**
 * Profile's "Open round reminder" switch (APP-2101). It reads on only when a
 * reminder can arrive: the preference is on and the system has not said no.
 * A golfer who picked "Not now" at Play's ask, or refused in iOS, sees it off.
 * Switching it on asks the system when it still may; once the system said no
 * for good, it points to Settings, and the switch reads on again when the app
 * comes back with the permission.
 */
export function useRoundReminderSwitch(): RoundReminderSwitch {
	const { t } = useI18n();
	const toast = useToast();
	const preferred = useRemindersOn();
	const granted = useReminderPermission();
	// Shows the choice while the system prompt is up, then what came of it.
	const [choosing, setChoosing] = useState<boolean | null>(null);

	async function choose(on: boolean) {
		if (!setRemindersOn(on)) toast.error(t.profile.saveError);
		if (!on) return;
		setChoosing(true);
		try {
			const answer = await requestReminderPermission(t.play.reminder.channel);
			if (answer === "denied") {
				showAlert(t.profile.roundReminder, t.profile.roundReminderDenied, [
					{ text: t.common.cancel, style: "cancel" },
					{
						text: t.profile.openSettings,
						// Settings did not open: say again where to allow it.
						onPress: () => {
							Linking.openSettings().catch(() =>
								toast.error(t.profile.roundReminderDenied),
							);
						},
					},
				]);
			}
		} finally {
			setChoosing(null);
		}
	}

	// Unknown permission (the first read is still on its way) trusts the
	// preference, so a granted phone does not flicker off.
	const real = preferred && granted !== false;
	return {
		on: choosing ?? real,
		setOn: (on) => void choose(on).catch(() => setChoosing(null)),
	};
}
