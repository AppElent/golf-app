import {
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { type Locale, LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider, darkColors } from "../../../theme";
import { ScorecardGrid } from "./scorecard-grid";
import { cardRows, cardStatsBySide } from "./scorecard-model";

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
			holes.map((n) => `hole ${n}: niet gespeeld`).join("; ");
		expect(
			screen.getByLabelText(
				`Piet, Uit 5: hole 10: 5 slagen; hole 11: opgeraapt; hole 12: Piet: geen score; ${rest([13, 14, 15, 16, 17, 18])}`,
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
		await fireEvent.press(screen.getByLabelText("Edit hole 1, Jan, 4 strokes"));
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

describe("ScorecardGrid stat rows (APP-1319)", () => {
	// Par 4, par 3, then seven par 4s.
	const statHoles = holes.map((h, i) => (i === 1 ? { ...h, par: 3 } : h));
	const statScores = [
		{
			holeIndex: 0,
			playerIndex: 0,
			strokes: 5,
			putts: 2,
			fir: false,
			firMiss: "right" as const,
			gir: false,
			penalties: 1,
		},
		{ holeIndex: 1, playerIndex: 0, strokes: 3, putts: 2, gir: true },
		{ holeIndex: 2, playerIndex: 0, nr: true, putts: 3 },
		{
			holeIndex: 3,
			playerIndex: 0,
			strokes: 3,
			putts: 1,
			fir: true,
			gir: true,
		},
		{ holeIndex: 0, playerIndex: 1, strokes: 4 },
	];
	const zero = statHoles.map(() => 0);
	const props = () => {
		const rows = cardRows(statHoles, statScores, [zero, zero]);
		return {
			holes: statHoles,
			rows,
			stats: cardStatsBySide(statHoles, statScores, rows),
		};
	};

	it("adds a running to-par and the rows the owner recorded", async () => {
		await renderGrid(props());
		// Jan has strokes only: no rows under his scores.
		expect(screen.getByTestId("stats-0")).toBeTruthy();
		expect(screen.queryByTestId("stats-1")).toBeNull();
		for (const row of ["toPar", "putts", "fairway", "green", "penalties"])
			expect(screen.getByTestId(`stat-${row}`)).toBeTruthy();
		// No bunker on any hole.
		expect(screen.queryByTestId("stat-bunker")).toBeNull();
		const toPar = within(screen.getByTestId("stat-toPar"));
		expect(toPar.getAllByText("+1")).toHaveLength(2);
		// Hole 4's birdie brings it back to even, which is also the nine's total.
		expect(toPar.getAllByText("E")).toHaveLength(2);
		expect(toPar.getByText("–")).toBeTruthy();
	});

	it("leaves the par 3 out of the fairways and the pick-up out of the putts", async () => {
		await renderGrid(props());
		expect(screen.getByTestId("fairway-right")).toBeTruthy();
		expect(screen.getAllByTestId(/^fairway-/)).toHaveLength(2);
		const fairway = within(screen.getByTestId("stat-fairway"));
		expect(fairway.getByText("50%")).toBeTruthy();
		// Two greens of three: the pick-up has none.
		expect(
			within(screen.getByTestId("stat-green")).getByText("67%"),
		).toBeTruthy();
		// 2 + 2 + 1: the pick-up's 3 putts don't count.
		expect(
			within(screen.getByTestId("stat-putts")).getByText("5"),
		).toBeTruthy();
	});

	it("reads a hole with its stats, not cell by cell", async () => {
		await renderGrid(props());
		expect(
			screen.getByLabelText(
				/^Piet, Total 11: hole 1: 5 strokes, 1 over overall, 2 putts, fairway missed right, green missed, 1 penalty; hole 2: 3 strokes, 1 over overall, 2 putts, green in regulation; hole 3: picked up; /,
			),
		).toBeTruthy();
	});

	it("puts the stats on a score's button while the round is played", async () => {
		await renderGrid({ ...props(), onHolePress: jest.fn() });
		expect(
			screen.getByLabelText(
				"Edit hole 4, Piet, 3 strokes, even overall, 1 putt, fairway hit, green in regulation",
			),
		).toBeTruthy();
		// The rows themselves are hidden from VoiceOver.
		expect(screen.queryByText("Putts")).toBeNull();
	});

	it("keeps each stat's total beside its name in large text", async () => {
		mockWindow.fontScale = 1.35;
		await renderGrid(props());
		const putts = within(screen.getByTestId("stats-0"));
		expect(putts.getByText("Putts")).toBeTruthy();
		expect(putts.getByText("5")).toBeTruthy();
		expect(putts.getByText("50%")).toBeTruthy();
		expect(putts.getByText("67%")).toBeTruthy();
	});

	it("counts a pick-up's tee shot, as the round's stats do", async () => {
		const scores = statScores.map((s) =>
			s.holeIndex === 2 ? { ...s, fir: false, firMiss: "left" as const } : s,
		);
		const rows = cardRows(statHoles, scores, [zero, zero]);
		await renderGrid({
			holes: statHoles,
			rows,
			stats: cardStatsBySide(statHoles, scores, rows),
		});
		expect(screen.getByTestId("fairway-left")).toBeTruthy();
		// Right on 1, left on 3 (picked up), hit on 4: one of three.
		expect(
			within(screen.getByTestId("stat-fairway")).getByText("33%"),
		).toBeTruthy();
		expect(
			screen.getByLabelText(/hole 3: picked up, fairway missed left; /),
		).toBeTruthy();
	});

	describe("in landscape", () => {
		const eighteen = Array.from({ length: 18 }, (_, i) => ({
			ref: String(i + 1),
			par: 4,
			strokeIndex: i + 1,
		}));
		const both = [
			{ holeIndex: 0, playerIndex: 0, strokes: 5 },
			{ holeIndex: 9, playerIndex: 0, strokes: 3 },
		];
		const zero18 = eighteen.map(() => 0);
		const wide = () => {
			const rows = cardRows(eighteen, both, [zero18]);
			return {
				holes: eighteen,
				players: [{ name: "Piet" }],
				rows,
				stats: cardStatsBySide(eighteen, both, rows),
			};
		};
		afterEach(() => {
			mockWindow.width = 375;
			mockWindow.height = 667;
		});

		it("shows all 18 holes in one grid with Out, In and Total", async () => {
			mockWindow.width = 667;
			mockWindow.height = 375;
			await renderGrid({ ...wide(), onHolePress: jest.fn() });
			expect(
				screen.getAllByText("Hole", { includeHiddenElements: true }),
			).toHaveLength(1);
			for (const name of ["Out", "In", "Tot"])
				expect(screen.getByText(name)).toBeTruthy();
			const hidden = { includeHiddenElements: true };
			const toPar = within(screen.getByTestId("stat-toPar", hidden));
			// Out +1, In −1, the round E.
			expect(toPar.getAllByText("+1", hidden)).toHaveLength(2);
			expect(toPar.getAllByText("−1", hidden)).toHaveLength(1);
			expect(toPar.getAllByText("E", hidden)).toHaveLength(2);
		});

		it("keeps the two nines in portrait", async () => {
			await renderGrid({ ...wide(), onHolePress: jest.fn() });
			expect(screen.getAllByText("Hole")).toHaveLength(2);
			expect(screen.queryByText("Tot")).toBeNull();
		});

		it("keeps one nine of nine holes in one grid", async () => {
			mockWindow.width = 667;
			mockWindow.height = 375;
			await renderGrid({ onHolePress: jest.fn() });
			expect(screen.getByText("Total")).toBeTruthy();
			expect(screen.queryByText("Tot")).toBeNull();
		});
	});
});
