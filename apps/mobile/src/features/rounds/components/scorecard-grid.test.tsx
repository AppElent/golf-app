import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { type Locale, LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider, darkColors } from "../../../theme";
import { ScorecardGrid } from "./scorecard-grid";
import { cardRows } from "./scorecard-model";

const holes = Array.from({ length: 9 }, (_, i) => ({
	ref: String(i + 1),
	par: 4,
	strokeIndex: i + 1,
}));
const players = [{ name: "Piet" }, { name: "Jan" }];
// Piet gets two strokes on hole 1; Jan, a plus player, gives one back on hole 9.
const received = [
	[2, 1, 0, 0, 0, 0, 0, 0, 0],
	[0, 0, 0, 0, 0, 0, 0, 0, -1],
];
const scores = [
	{ holeIndex: 0, playerIndex: 0, strokes: 5 },
	{ holeIndex: 0, playerIndex: 1, strokes: 4 },
];

async function renderIn(locale: Locale) {
	writePreference(PREFERENCE_KEYS.locale, locale);
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<ScorecardGrid
					holes={holes}
					players={players}
					rows={cardRows(holes, scores, received)}
					received={received}
				/>
			</LocaleProvider>
		</AppearanceProvider>,
	);
}

describe("ScorecardGrid stroke dots", () => {
	it("draws strokes received filled and strokes given back hollow", async () => {
		await renderIn("en");
		expect(screen.getAllByTestId("stroke-dot")).toHaveLength(3);
		expect(screen.getAllByTestId("stroke-dot-given")).toHaveLength(1);
	});

	it("says who gives a stroke back", async () => {
		await renderIn("nl");
		expect(screen.getByHintText("Jan geeft 1 slag terug")).toBeTruthy();
		expect(screen.getByHintText("Piet krijgt 2 slagen")).toBeTruthy();
	});

	it("keeps clear space between the dots and a boxed score (APP-1021)", async () => {
		await renderIn("en");
		// Piet's 5 on hole 1 is a boxed bogey under two dots.
		const dots = screen.getAllByTestId("stroke-dots")[0];
		const dot = StyleSheet.flatten(
			screen.getAllByTestId("stroke-dot")[0].props.style,
		);
		// The score cell: the nearest ancestor that pads its score below the dots.
		let cell = dots.parent;
		while (
			cell &&
			StyleSheet.flatten(cell.props.style)?.paddingTop === undefined
		)
			cell = cell.parent;
		const { paddingTop } = StyleSheet.flatten(cell?.props.style);
		const dotsBottom = StyleSheet.flatten(dots.props.style).top + dot.height;
		expect(paddingTop - dotsBottom).toBeGreaterThanOrEqual(3);
	});
});

describe("ScorecardGrid scoring colours (APP-1248)", () => {
	it("draws each mark in its scoring token, an albatross apart from an eagle", async () => {
		writePreference(PREFERENCE_KEYS.locale, "en");
		writePreference(PREFERENCE_KEYS.appearance, "dark");
		// Par 4s: 1 is an albatross, 2 an eagle, 3 a birdie, 5 a bogey, 7 a double.
		const marked = [1, 2, 3, 4, 5, 7].map((strokes, holeIndex) => ({
			holeIndex,
			playerIndex: 0,
			strokes,
		}));
		const none = [Array.from({ length: 9 }, () => 0)];
		await render(
			<AppearanceProvider>
				<LocaleProvider>
					<ScorecardGrid
						holes={holes}
						players={[{ name: "Piet" }]}
						rows={cardRows(holes, marked, none)}
					/>
				</LocaleProvider>
			</AppearanceProvider>,
		);
		const border = (id: string) =>
			StyleSheet.flatten(screen.getByTestId(id).props.style).borderColor;
		expect(border("mark-albatross")).toBe(darkColors.albatross);
		expect(border("mark-eagle")).toBe(darkColors.eagle);
		expect(border("mark-birdie")).toBe(darkColors.birdie);
		expect(border("mark-bogey")).toBe(darkColors.bogey);
		expect(border("mark-double")).toBe(darkColors.double);
		// Par has no shape to colour.
		expect(screen.queryByTestId("mark-par")).toBeNull();
		writePreference(PREFERENCE_KEYS.appearance, "system");
	});
});
