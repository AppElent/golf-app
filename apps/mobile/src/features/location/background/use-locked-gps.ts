import { useState } from "react";
import { useI18n } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import {
	backgroundLocationPreferred,
	setBackgroundLocationPreferred,
	useBackgroundLocationActive,
} from "./background-location-preference";

export type LockedGps = { on: boolean; setOn: (on: boolean) => void };

/**
 * The "GPS while locked" switch, as Profile and Play's round menu offer it.
 * Shows the choice while iOS asks for Always, then what came of it; a refusal
 * explains where to allow it. A choice that is already stored shows off because
 * Always was withdrawn: switching it on again stays off until Always is back.
 */
export function useLockedGps(): LockedGps {
	const { t } = useI18n();
	const active = useBackgroundLocationActive();
	const [choosing, setChoosing] = useState<boolean | null>(null);

	async function choose(on: boolean) {
		if (!on || !backgroundLocationPreferred()) setChoosing(on);
		const { needsSettings } = await setBackgroundLocationPreferred(on);
		setChoosing(null);
		if (needsSettings) {
			showAlert(t.profile.locationLocked, t.profile.locationLockedDenied);
		}
	}

	return { on: choosing ?? active, setOn: (on) => void choose(on) };
}
