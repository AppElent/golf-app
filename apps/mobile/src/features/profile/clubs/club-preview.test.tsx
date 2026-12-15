import { render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { rowSpokenLabel } from "../../../ui/inset-list.shared";
import { ClubPicture } from "./club-picture";
import { ClubPreview } from "./club-preview";

function preview(name: string) {
	return (
		<AppearanceProvider>
			<LocaleProvider>
				<ClubPreview name={name} />
			</LocaleProvider>
		</AppearanceProvider>
	);
}

it("announces a new kind once, leaving a blank draft unclassified", async () => {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	const announce = jest
		.spyOn(AccessibilityInfo, "announceForAccessibility")
		.mockImplementation(() => {});
	const view = await render(preview("7i"));
	expect(screen.getByLabelText("Type op basis van naam, IJzer")).toBeTruthy();
	await view.rerender(preview(" "));
	expect(screen.getByLabelText("Type op basis van naam")).toBeTruthy();
	await view.rerender(preview("Rescue"));
	await view.rerender(preview("Rescue 4"));
	await view.rerender(preview("Chipper"));
	expect(screen.getByLabelText("Type op basis van naam, Overig")).toBeTruthy();
	expect(announce.mock.calls).toEqual([["Hybride"], ["Overig"]]);
	announce.mockRestore();
});

it("localises the same club in English", async () => {
	writePreference(PREFERENCE_KEYS.locale, "en");
	await render(preview("Houten 5"));
	expect(screen.getByLabelText("Type based on name, Wood")).toBeTruthy();
});

it("speaks the picture once with its row", () => {
	const leading = {
		illustration: <ClubPicture kind="driver" />,
		label: "Driver",
	};
	expect(rowSpokenLabel({ leading, title: "DR", value: "230 m" })).toBe(
		"DR, Driver, 230 m",
	);
	expect(rowSpokenLabel({ leading, title: "driver", value: "230 m" })).toBe(
		"driver, 230 m",
	);
});
