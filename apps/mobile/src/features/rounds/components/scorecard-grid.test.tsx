import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { type Locale, LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider, darkColors } from "../../../theme";
import { ScorecardGrid } from "./scorecard-grid";
import { cardRows } from "./scorecard-model";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));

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

async function renderGrid(
	props: Partial<Parameters<typeof ScorecardGrid>[0]> = {},
	locale: Locale = "en",
) {
	writePreference(PREFERENCE_KEYS.locale, locale);
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<ScorecardGrid
					holes={holes}
					players={players}
					rows={cardRows(holes, scores, received)}
					{...props}
				/>
			</LocaleProvider>
		</AppearanceProvider>,
	);
}

const style = (id: string) =>
	StyleSheet.flatten(screen.getByTestId(id).props.style);

afterEach(() => {
	mockWindow.fontScale = 1;
	writePreference(PREFERENCE_KEYS.appearance, "system");
});

describe("ScorecardGrid stroke dots", () => {
	it("draws strokes received filled and strokes given back hollow", async () => {
		await renderGrid({ received });
		expect(screen.getAllByTestId("stroke-dot")).toHaveLength(3);
		expect(screen.getAllByTestId("stroke-dot-given")).toHaveLength(1);
	});

	it("says who gives a stroke back", async () => {
		await renderGrid({ received, onHolePress: jest.fn() }, "nl");
		expect(screen.getByHintText("Jan geeft 1 slag terug")).toBeTruthy();
		expect(screen.getByHintText("Piet krijgt 2 slagen")).toBeTruthy();
	});

	it("keeps the dots off a filled score (APP-1021)", async () => {
		await renderGrid({ received });
		// Piet's 5 on hole 1 is a filled bogey under two dots.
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
		expect(paddingTop - dotsBottom).toBeGreaterThanOrEqual(2);
	});
});

describe("ScorecardGrid results", () => {
	it("fills each colour step in its own colour and shape", async () => {
		writePreference(PREFERENCE_KEYS.appearance, "dark");
		// Par 4s: an eagle, a birdie, a par, a bogey, a double and a triple.
		const results = [2, 3, 4, 5, 6, 7].map((strokes, holeIndex) => ({
			holeIndex,
			playerIndex: 0,
			strokes,
		}));
		await renderGrid({
			players: [{ name: "Piet" }],
			rows: cardRows(holes, results, [holes.map(() => 0)]),
		});
		const round = (id: string) => style(id).borderRadius > 100;
		expect(style("fill-eagle").backgroundColor).toBe(darkColors.eagleFill);
		expect(style("fill-birdie").backgroundColor).toBe(darkColors.birdieFill);
		expect(style("fill-bogey").backgroundColor).toBe(darkColors.bogeyFill);
		expect(style("fill-double").backgroundColor).toBe(darkColors.doubleFill);
		expect(style("fill-triple").backgroundColor).toBe(darkColors.tripleFill);
		expect(["fill-eagle", "fill-birdie"].every(round)).toBe(true);
		expect(["fill-bogey", "fill-double", "fill-triple"].some(round)).toBe(
			false,
		);
		// Par has no shape to colour.
		expect(screen.queryByTestId("fill-par")).toBeNull();
	});

	it("shows a pick-up as a dash and a missing score as a question mark", async () => {
		await renderGrid({
			rows: cardRows(
				holes,
				[
					{ holeIndex: 0, playerIndex: 0, strokes: 4 },
					{ holeIndex: 1, playerIndex: 0, nr: true },
					{ holeIndex: 1, playerIndex: 1, strokes: 4 },
				],
				received,
			),
		});
		expect(screen.getAllByText("–")).toHaveLength(1);
		expect(screen.getAllByText("?")).toHaveLength(1);
	});
});

describe("ScorecardGrid for a screen reader", () => {
	const eighteen = Array.from({ length: 18 }, (_, i) => ({
		// A round 10–18 + 1–9.
		ref: String(((i + 9) % 18) + 1),
		par: 4,
		strokeIndex: i + 1,
	}));

	it("reads a side's nine as one element when there is nothing to edit", async () => {
		const rows = cardRows(
			eighteen,
			[
				{ holeIndex: 0, playerIndex: 0, strokes: 5 },
				{ holeIndex: 1, playerIndex: 0, nr: true },
				{ holeIndex: 2, playerIndex: 1, strokes: 4 },
			],
			[eighteen.map(() => 0), eighteen.map(() => 0)],
		);
		await renderGrid({ holes: eighteen, rows }, "nl");
		const rest = (holes: number[]) =>
			holes.map((n) => `hole ${n} niet gespeeld`).join(", ");
		expect(
			screen.getByLabelText(
				`Piet, Uit 5: hole 10 5, hole 11 opgeraapt, hole 12 Piet: geen score, ${rest([13, 14, 15, 16, 17, 18])}`,
			),
		).toBeTruthy();
		// No score in this nine, so no total.
		expect(
			screen.getByLabelText(`Jan, In: ${rest([1, 2, 3, 4, 5, 6, 7, 8, 9])}`),
		).toBeTruthy();
		expect(screen.queryAllByRole("button")).toHaveLength(0);
		// The hole and par rows add nothing to that.
		expect(screen.queryByText("Uit")).toBeNull();
		expect(
			screen.getAllByText("Uit", { includeHiddenElements: true }),
		).toHaveLength(1);
	});

	it("keeps one button per cell while the round is played", async () => {
		const onHolePress = jest.fn();
		await renderGrid({ onHolePress, currentHole: 1 });
		// The hole row and two sides.
		expect(screen.getAllByRole("button")).toHaveLength(3 * 9);
		// A score's button says whose score it is.
		await fireEvent.press(screen.getByLabelText("Edit hole 1, Jan, 4"));
		expect(onHolePress).toHaveBeenCalledWith(0);
		expect(screen.getByLabelText("Edit hole 2, Piet, not played")).toBeTruthy();
		const current = screen.getByLabelText("Edit hole 2");
		expect(
			StyleSheet.flatten(current.props.style).backgroundColor,
		).toBeTruthy();
	});
});

describe("ScorecardGrid at the large text sizes", () => {
	it("moves the name and total of each side above its nine", async () => {
		mockWindow.fontScale = 1.35;
		await renderGrid({ onHolePress: jest.fn() }, "nl");
		expect(screen.getByText("Totaal · par 36")).toBeTruthy();
		expect(screen.queryByText("Hole")).toBeNull();
		expect(screen.getAllByText("Piet")).toHaveLength(1);
	});

	it("puts a lone side's total on the line of the nine", async () => {
		mockWindow.fontScale = 1.35;
		await renderGrid({
			players: [{ name: "Piet" }],
			rows: cardRows(
				holes,
				[
					{ holeIndex: 0, playerIndex: 0, strokes: 5 },
					{ holeIndex: 1, playerIndex: 0, strokes: 6 },
				],
				[holes.map(() => 0)],
			),
			onHolePress: jest.fn(),
		});
		expect(screen.getByText("Total · par 36")).toBeTruthy();
		expect(screen.getAllByText("11")).toHaveLength(1);
		expect(screen.queryByText("Piet")).toBeNull();
	});
});
