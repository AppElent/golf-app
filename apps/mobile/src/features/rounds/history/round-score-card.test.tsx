import { render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import type { ScoreFigures } from "./round-detail-model";
import { RoundScoreCard } from "./round-score-card";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));

const base: ScoreFigures = {
	figures: [
		{ label: "Score", value: "88", sub: "+16" },
		{ label: "Punten", value: "39" },
	],
	partial: null,
	stats: [
		{ label: "Netto", value: "69", sub: "−3" },
		{ label: "Differential", value: "13,9" },
		{ label: "Putts", value: "36" },
		{ label: "Fairways", value: "6/14" },
	],
};

const card = (over: Partial<ScoreFigures> = {}) => {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	return render(
		<AppearanceProvider>
			<LocaleProvider>
				<RoundScoreCard {...base} {...over} />
			</LocaleProvider>
		</AppearanceProvider>,
	);
};

describe("RoundScoreCard", () => {
	it.each([1, 1.35])("reads each figure as one at text size %d", async (n) => {
		mockWindow.fontScale = n;
		await card();
		for (const label of [
			"Score, 88, +16",
			"Punten, 39",
			"Netto, 69, −3",
			"Differential, 13,9",
			"Putts, 36",
			"Fairways, 6/14",
		]) {
			expect(screen.getByLabelText(label)).toBeTruthy();
		}
		expect(screen.queryByText(/^Over /)).toBeNull();
		mockWindow.fontScale = 1;
	});

	it("says over how many holes, and what was picked up", async () => {
		await card({ partial: { scored: 17, holes: 18, pickedUp: 1 } });
		expect(screen.getByText("Over 17 van 18 holes · 1 opgeraapt")).toBeTruthy();
		await screen.unmount();
		await card({ partial: { scored: 7, holes: 18, pickedUp: 0 } });
		expect(screen.getByText("Over 7 van 18 holes")).toBeTruthy();
	});
});
