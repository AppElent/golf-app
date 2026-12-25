import { render } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { PlayRail } from "./play-rail";

it("speaks the flag and selects it over a nearby edge without moving either edge", async () => {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	const at = (meters: number, east = 0) => ({
		lat: meters / 111195,
		lng: east / 111195,
	});
	const tee = at(0),
		green = at(100),
		pin = at(103);
	const greenRing = [at(96, -4), at(104, -4), at(104, 4), at(96, 4)];
	const screen = await render(
		<AppearanceProvider>
			<LocaleProvider>
				<PlayRail
					top={50}
					bottom={50}
					width={80}
					anchors={{ tee, green, greenRing, spanMeters: 100 }}
					geometry={{
						tees: [],
						greens: [greenRing],
						bunkers: [],
						fairways: [],
						water: [],
					}}
					player={tee}
					pin={pin}
					target={pin}
					units="m"
					onAim={jest.fn()}
				/>
			</LocaleProvider>
		</AppearanceProvider>,
	);
	expect(screen.getByText("Vlag")).toBeTruthy();
	expect(screen.getByTestId("rail-center").props.accessibilityLabel).toBe(
		"Vlag, 103 meter. Richtpunt staat hier.",
	);
	expect(screen.getByTestId("rail-back").props.accessibilityLabel).toMatch(
		/^Achter, 104 meter/,
	);
	expect(
		screen.getByTestId("rail-back").props.accessibilityState.selected,
	).toBe(false);
	expect(screen.getByTestId("rail-front").props.accessibilityLabel).toMatch(
		/^Voor, 96 meter/,
	);
});
