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

const inApp = (over: Partial<ScoreFigures> = {}) => (
	<AppearanceProvider>
		<LocaleProvider>
			<RoundScoreCard {...base} {...over} />
		</LocaleProvider>
	</AppearanceProvider>
);
const card = (over: Partial<ScoreFigures> = {}) => {
	writePreference(PREFERENCE_KEYS.locale, "nl");
	return render(inApp(over));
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

	// On iOS a figure that stays through the switch keeps its old size. Jest does
	// not lay out views, so this checks that it is a new view.
	it.each([3.571, 1.786])(
		"lays the figures out again at font scale %d and back, twice (APP-1554)",
		async (large) => {
			const figures = () =>
				["Score, 88, +16", "Punten, 39"].map((label) =>
					screen.getByLabelText(label),
				);
			const { rerender } = await card();
			let before = figures();

			for (const fontScale of [large, 1, large, 1]) {
				mockWindow.fontScale = fontScale;
				await rerender(inApp());
				const after = figures();
				after.forEach((view, i) => {
					expect(view).not.toBe(before[i]);
				});
				before = after;
			}
			for (const view of before) expect(view).toHaveStyle({ flex: 1 });
		},
	);
});
