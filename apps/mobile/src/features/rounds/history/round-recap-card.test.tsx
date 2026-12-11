import { roundRecap } from "@fairway/core/recap";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { type Locale, LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider, darkColors } from "../../../theme";
import { RoundRecapCard } from "./round-recap-card";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));

const pars = [4, 4, 3, 4, 5, 4, 4, 4, 4];
const holes = pars.map((par, i) => ({ par, strokeIndex: i + 1 }));
const refs = pars.map((_, i) => ({ ref: String(i + 1) }));

const inApp = (strokes: (number | null)[]) => (
	<AppearanceProvider>
		<LocaleProvider>
			<RoundRecapCard
				recap={roundRecap(holes, strokes, undefined)}
				holes={refs}
				vsPar={(n) => (n > 0 ? `+${n}` : String(n))}
				grid={<Text>grid</Text>}
				footer={<Text>leak</Text>}
			/>
		</LocaleProvider>
	</AppearanceProvider>
);
const card = (strokes: (number | null)[], locale: Locale = "en") => {
	writePreference(PREFERENCE_KEYS.locale, locale);
	return render(inApp(strokes));
};

const swatch = (bucket: string) =>
	StyleSheet.flatten(screen.getByTestId(`recap-mark-${bucket}`).props.style);

afterEach(() => {
	mockWindow.fontScale = 1;
	writePreference(PREFERENCE_KEYS.appearance, "system");
});

describe("RoundRecapCard", () => {
	it("counts an albatross on its own and names a hole-in-one", async () => {
		// Hole 3 (par 3) in 1, hole 5 (par 5) in 2.
		await card([4, 4, 1, 4, 2, 4, 4, 4, 4]);
		expect(screen.getByText("Hole-in-one on hole 3")).toBeTruthy();
		expect(screen.getByText("Albatross+")).toBeTruthy();
		expect(screen.getByText("Eagle")).toBeTruthy();
		expect(screen.getByText("Albatross on hole 5")).toBeTruthy();
	});

	it("keeps the usual five columns without an albatross", async () => {
		await card([4, 4, 3, 4, 5, 4, 4, 4, 5]);
		expect(screen.queryByText("Albatross+")).toBeNull();
		expect(screen.queryByText(/Hole-in-one/)).toBeNull();
		expect(screen.getByText("Double+")).toBeTruthy();
	});

	it("draws each result as the grid does", async () => {
		writePreference(PREFERENCE_KEYS.appearance, "dark");
		await card([4, 4, 1, 4, 2, 4, 4, 4, 4]);
		expect(swatch("albatross").backgroundColor).toBe(darkColors.eagleFill);
		expect(swatch("eagle").backgroundColor).toBe(darkColors.eagleFill);
		expect(swatch("birdie").backgroundColor).toBe(darkColors.birdieFill);
		expect(swatch("bogey").backgroundColor).toBe(darkColors.bogeyFill);
		expect(swatch("double").backgroundColor).toBe(darkColors.doubleFill);
		expect(swatch("par").backgroundColor).toBeUndefined();
		expect(swatch("par").borderColor).toBe(darkColors.borderStrong);
		// Under par is a circle, over par a square.
		expect(swatch("birdie").borderRadius).toBeGreaterThan(7);
		expect(swatch("bogey").borderRadius).toBe(4);
	});

	it("reads the counts as one sentence without the zeros", async () => {
		const strokes = [3, 4, 3, 5, 6, 5, 6, 7, 4];
		await card(strokes);
		expect(
			screen.getByLabelText(
				"1 birdie, 3 pars, 3 bogeys, 2 double bogeys or worse",
			),
		).toBeTruthy();
		await screen.unmount();
		await card(strokes, "nl");
		expect(
			screen.getByLabelText(
				"1 birdie, 3 pars, 3 bogeys, 2 dubbel bogeys of slechter",
			),
		).toBeTruthy();
	});

	it("shows only the grid before the first score", async () => {
		await card(pars.map(() => null));
		expect(screen.getByText("grid")).toBeTruthy();
		expect(screen.queryByText("Double+")).toBeNull();
		expect(screen.queryByText("leak")).toBeNull();
	});

	it("turns the counts into rows at the large text sizes", async () => {
		const direction = () => {
			const row = screen.getByTestId("recap-mark-bogey").parent;
			return StyleSheet.flatten(row?.props.style).flexDirection;
		};
		await card(pars);
		expect(direction()).toBeUndefined();
		await screen.unmount();
		mockWindow.fontScale = 1.35;
		await card(pars);
		expect(direction()).toBe("row");
	});

	// On iOS a column that stays through the switch keeps its old size and
	// pushes the last results off the card. Jest does not lay out views, so this
	// checks that each result is a new view when the layout switches.
	it.each([3.571, 1.786])(
		"lays every result out again at font scale %d and back, twice (APP-1554)",
		async (large) => {
			const result = (bucket: string) =>
				screen.getByTestId(`recap-mark-${bucket}`).parent;
			const buckets = ["eagle", "birdie", "par", "bogey", "double"];
			const strokes = [3, 4, 3, 5, 6, 5, 6, 7, 4];
			const { rerender } = await card(strokes);
			let before = buckets.map(result);

			for (const fontScale of [large, 1, large, 1]) {
				mockWindow.fontScale = fontScale;
				await rerender(inApp(strokes));
				const after = buckets.map(result);
				after.forEach((view, i) => {
					expect(view).not.toBe(before[i]);
				});
				before = after;
			}

			for (const view of before) expect(view).toHaveStyle({ flex: 1 });
			expect(screen.getByText("Double+")).toBeTruthy();
			expect(
				screen.getByLabelText(
					"1 birdie, 3 pars, 3 bogeys, 2 double bogeys or worse",
				),
			).toBeTruthy();
		},
	);
});
