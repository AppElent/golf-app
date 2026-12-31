import { render } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { PlayNoMap } from "./play-hole-view";

jest.mock("expo-symbols", () => ({ SymbolView: () => null }));
// The map stack needs native modules; PlayNoMap never draws it.
jest.mock("../hole/hole-canvas", () => ({ HoleCanvas: () => null }));

function renderNoMap(props: { scorecard?: boolean; simulated?: boolean }) {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	return render(
		<AppearanceProvider>
			<LocaleProvider>
				<PlayNoMap top={0} {...props} />
			</LocaleProvider>
		</AppearanceProvider>,
	);
}

describe("PlayNoMap", () => {
	it("tells a real round on a scorecard course that score and handicap count", async () => {
		const screen = await renderNoMap({ scorecard: true });
		expect(screen.getByText("Baan zonder kaart")).toBeTruthy();
		expect(
			screen.getByText(
				"Je speelt van de scorekaart. Score en handicap tellen gewoon mee; afstanden tot de green zijn er niet.",
			),
		).toBeTruthy();
	});

	it("leaves saving to the banner in a simulated round on a scorecard course", async () => {
		const screen = await renderNoMap({ scorecard: true, simulated: true });
		expect(
			screen.getByText(
				"Je speelt van de scorekaart; afstanden tot de green zijn er niet.",
			),
		).toBeTruthy();
		expect(screen.queryByText(/handicap/i)).toBeNull();
	});

	it("keeps the missing-geometry hint for a mapped course's hole", async () => {
		const screen = await renderNoMap({ simulated: true });
		expect(
			screen.getByText(
				"De geometrie van deze hole ontbreekt in OpenStreetMap.",
			),
		).toBeTruthy();
	});
});
