import { useState } from "react";
import { useI18n } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import {
	setBackgroundLocationPreferred,
	useBackgroundLocationPreferred,
} from "./background-location-preference";

export type LockedGps = { on: boolean; setOn: (on: boolean) => void };

/**
 * The "GPS while locked" switch, as Profile and Play's round menu offer it.
 * Shows the choice while iOS asks for Always, then what came of it; a refusal
 * explains where to allow it.
 */
export function useLockedGps(): LockedGps {
	const { t } = useI18n();
	const stored = useBackgroundLocationPreferred();
	const [choosing, setChoosing] = useState<boolean | null>(null);

	async function choose(on: boolean) {
		setChoosing(on);
		const { needsSettings } = await setBackgroundLocationPreferred(on);
		setChoosing(null);
		if (needsSettings) {
			showAlert(t.profile.locationLocked, t.profile.locationLockedDenied);
		}
	}

	return { on: choosing ?? stored, setOn: (on) => void choose(on) };
}
