import type { LeakHole, LeakRound } from "@fairway/core/leak";
import {
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react-native";
import { Platform } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { StatsScreen } from "./stats-screen";

type Owner = {
	strokes: number;
	vsPar: number;
	putts: number | null;
	holesWithPutts: number;
	firMade: number;
	firEligible: number;
	firMissLeft: number;
	firMissRight: number;
	girMade: number;
	girHoles: number;
};

interface HistoryRow {
	_id: string;
	startedAt: number;
	courseName: string;
	holeCount: number;
	differential: number | null;
	owner: Owner;
}

/** A window that can take large text. */
const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
const mockPush = jest.fn();

let mockHistory: HistoryRow[] = [];
let mockResults: {
	par: number;
	strokes: number | null;
	fir?: boolean;
	teeClub?: string;
}[] = [];
let mockLeak: { rounds: LeakRound[]; round: null } = {
	rounds: [],
	round: null,
};

jest.mock("@expo/ui/community/menu", () => ({
	MenuView: ({
		children,
		actions,
		onOpenMenu,
		onCloseMenu,
		onPressAction,
	}: import("react").PropsWithChildren<{
		actions: unknown[];
		onOpenMenu: () => void;
		onCloseMenu: () => void;
		onPressAction: () => void;
	}>) => {
		const { View } = require("react-native");
		return (
			<View
				testID="menu"
				onOpenMenu={onOpenMenu}
				onCloseMenu={onCloseMenu}
				actions={actions}
				onPressAction={onPressAction}
			>
				{children}
			</View>
		);
	},
}));
jest.mock("@expo/ui/swift-ui", () => {
	const { View } = require("react-native");
	return {
		...jest.requireActual("@expo/ui/swift-ui"),
		Menu: ({
			label,
			children,
			modifiers,
		}: import("react").PropsWithChildren<{
			label: import("react").ReactNode;
			modifiers: unknown[];
		}>) => (
			<View testID="swift-menu" modifiers={modifiers}>
				{label}
				{children}
			</View>
		),
		Toggle: ({
			label,
			isOn,
			onIsOnChange,
		}: {
			label: string;
			isOn: boolean;
			onIsOnChange: () => void;
		}) => (
			<View
				testID="swift-toggle"
				accessibilityLabel={label}
				accessibilityState={{ checked: isOn }}
				onIsOnChange={onIsOnChange}
			/>
		),
	};
});
jest.mock("../../../convex/api", () => ({
	api: {
		rounds: {
			history: "history",
			statsIndex: "index",
			statsBatch: "batch",
			leakRounds: "leakRounds",
		},
		clubs: { list: "clubs" },
		shots: { mine: "shots" },
	},
}));
jest.mock("../../../convex/query-cache", () => ({
	useQueryBatches: (_query: string, batches: { ids: string[] }[]) =>
		batches.map(({ ids }) =>
			ids.map((id, i) => ({
				...mockHistory.find((r) => r._id === id),
				results: i === 0 ? mockResults : [],
			})),
		),
	useQuery: (query: string) =>
		({
			history: mockHistory,
			index: mockHistory.map((r) => ({ ...r, courseId: r.courseName })),
			leakRounds: mockLeak,
			clubs: [],
			shots: [],
		})[query],
}));
jest.mock("../../profile/use-units", () => ({ useUnits: () => "meters" }));
// The React Native drawing of the rows: the SwiftUI one has no queryable text.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("expo-router", () => ({
	useRouter: () => ({ navigate: jest.fn(), push: mockPush }),
}));

const owner = (o: Partial<Owner> = {}): Owner => ({
	strokes: 0,
	vsPar: 0,
	putts: null,
	holesWithPutts: 0,
	firMade: 0,
	firEligible: 0,
	firMissLeft: 0,
	firMissRight: 0,
	girMade: 0,
	girHoles: 0,
	...o,
});

const played = {
	_id: "n",
	startedAt: Date.UTC(2026, 5, 1, 12),
	courseName: "De Pan",
};

/** A 9-hole round with every stat recorded. */
const nine: HistoryRow = {
	...played,
	holeCount: 9,
	differential: 20.1,
	owner: owner({
		strokes: 46,
		vsPar: 10,
		putts: 17,
		holesWithPutts: 9,
		firMade: 4,
		firEligible: 7,
		girMade: 3,
		girHoles: 9,
	}),
};

const inApp = () => (
	<AppearanceProvider>
		<LocaleProvider>
			<StatsScreen />
		</LocaleProvider>
	</AppearanceProvider>
);
const stats = () => render(inApp());

beforeEach(() => {
	mockHistory = [];
	mockResults = [];
	mockLeak = { rounds: [], round: null };
	mockWindow.fontScale = 1;
	mockPush.mockClear();
});

describe("StatsScreen on sparse data", () => {
	it("shows the empty state without rounds", async () => {
		await stats();
		expect(screen.getByText("No stats yet")).toBeTruthy();
	});

	it("hides every average of an 18-hole round without owner scores", async () => {
		mockHistory = [
			{ ...played, holeCount: 18, differential: null, owner: owner() },
		];
		await stats();
		expect(screen.queryByText("Score (18 holes)")).toBeNull();
		expect(screen.queryByText("To par (18 holes)")).toBeNull();
		expect(screen.queryByText("Putts per 18")).toBeNull();
		expect(screen.queryByText("E")).toBeNull();
		expect(screen.getByText("Mark your tee shot to see this")).toBeTruthy();
		expect(screen.getByText("Mark your green to see this")).toBeTruthy();
		expect(
			screen.getByText("3 more rounds to your would-be handicap"),
		).toBeTruthy();
	});

	it("shows one 9-hole round with its samples", async () => {
		mockHistory = [nine];
		mockResults = [
			{ par: 4, strokes: 5 },
			{ par: 3, strokes: 3 },
		];
		await stats();
		expect(screen.queryByText("Score (18 holes)")).toBeNull();
		expect(screen.getByText("Score (9 holes)")).toBeTruthy();
		expect(screen.getAllByText("1 round · 9 holes")).toHaveLength(2);
		expect(screen.getByText("1 round · 9 holes (from 9 holes)")).toBeTruthy();
		expect(screen.getByText("57%")).toBeTruthy();
		expect(screen.getByText("4 of 7")).toBeTruthy();
		expect(screen.getByText("3 of 9")).toBeTruthy();
		expect(
			screen.getByText("2 more rounds to your would-be handicap"),
		).toBeTruthy();
		expect(screen.getByLabelText("1 of 3 rounds")).toBeTruthy();
	});

	it("shows fairways per tee club, without a share for unknown results (APP-1320)", async () => {
		mockHistory = [nine];
		mockResults = [
			{ par: 4, strokes: 5, fir: true, teeClub: "Driver" },
			{ par: 5, strokes: 5, fir: false, teeClub: "Driver" },
			{ par: 4, strokes: 5, teeClub: "Driver" },
			{ par: 4, strokes: 5, teeClub: "5i" },
			{ par: 3, strokes: 3, teeClub: "7i" },
		];
		await stats();
		expect(screen.getByText("FAIRWAYS PER TEE CLUB")).toBeTruthy();
		expect(screen.getByText("3 tee shots · 1 of 2 hit")).toBeTruthy();
		expect(screen.getByText("1 tee shot · No result recorded")).toBeTruthy();
		expect(screen.getByText("—")).toBeTruthy();
		expect(screen.queryByText("7i")).toBeNull();
	});

	it("hides fairways per tee club without a club", async () => {
		mockHistory = [nine];
		mockResults = [{ par: 4, strokes: 5, fir: true }];
		await stats();
		expect(screen.queryByText("FAIRWAYS PER TEE CLUB")).toBeNull();
	});

	it("separates 9 and 18-hole rounds and buckets an albatross", async () => {
		mockHistory = [
			{
				...played,
				_id: "eighteen",
				holeCount: 18,
				differential: 18.4,
				owner: owner({
					strokes: 88,
					vsPar: 16,
					putts: 32,
					holesWithPutts: 18,
					firMade: 9,
					firEligible: 14,
					girMade: 6,
					girHoles: 18,
				}),
			},
			nine,
		];
		mockResults = [
			{ par: 5, strokes: 2 },
			{ par: 3, strokes: 1 },
			{ par: 4, strokes: 4 },
		];
		await stats();
		expect(screen.getByText("Score (18 holes)")).toBeTruthy();
		expect(screen.getByText("Score (9 holes)")).toBeTruthy();
		expect(screen.getByText("2 rounds · 27 holes")).toBeTruthy();
		expect(
			screen.getByText("1 more round to your would-be handicap"),
		).toBeTruthy();
		expect(screen.getByLabelText("Albatross or better: 1, 33%")).toBeTruthy();
		expect(screen.getByLabelText("Eagles: 1, 33%")).toBeTruthy();
	});
});

describe("StatsScreen at large text", () => {
	beforeEach(() => {
		mockHistory = [nine];
		mockResults = [{ par: 5, strokes: 2 }];
	});
	const score = () => screen.getByLabelText("Albatross or better: 1, 100%");
	const pending = () => screen.getByTestId("handicap-pending");

	it("keeps the label beside the bar and the ring at the default size", async () => {
		await stats();
		expect(score()).toHaveStyle({ flexDirection: "row" });
		expect(within(score()).getByText("Albatross or better")).toHaveStyle({
			width: 132,
		});
		// Without it the bar pushes the percentage off the card.
		expect(within(score()).getByText("100%").parent).toHaveStyle({ flex: 1 });
		expect(pending()).toHaveStyle({ flexDirection: "row", padding: 24 });
	});

	// 1.35 is where the rows stack; 3.571 is the largest iOS text size.
	it.each([1.35, 3.571])("stacks both at font scale %d", async (fontScale) => {
		mockWindow.fontScale = fontScale;
		await stats();
		expect(score()).toHaveStyle({ flexDirection: "column" });
		expect(within(score()).getByText("Albatross or better")).not.toHaveStyle({
			width: 132,
		});
		expect(within(score()).getByText("100%")).toBeTruthy();
		expect(pending()).toHaveStyle({ flexDirection: "column", padding: 16 });
		expect(screen.getByLabelText("1 of 3 rounds")).toBeTruthy();
	});

	// On iOS a text column that stays through the switch keeps its old size and
	// runs off the card. Jest does not lay out views, so this checks that the
	// column is a new view.
	it.each([3.571, 1.786])(
		"lays the handicap card out again at font scale %d and back, twice (APP-1554)",
		async (large) => {
			const text = () =>
				within(pending()).getByText("2 more rounds to your would-be handicap")
					.parent;
			const { rerender } = await stats();
			const card = pending();
			let before = text();

			for (const fontScale of [large, 1, large, 1]) {
				mockWindow.fontScale = fontScale;
				await rerender(inApp());
				expect(text()).not.toBe(before);
				before = text();
				expect(pending()).toBe(card);
			}
			expect(card).toHaveStyle({ flexDirection: "row" });
			expect(before).toHaveStyle({ flex: 1 });
		},
	);
});

/** An 18-hole round of pars with 2 putts; `threePutts` holes take 3. */
function leakRound(i: number, differential: number, threePutts = 0): LeakRound {
	const holes: LeakHole[] = Array.from({ length: 18 }, (_, h) => ({
		ref: String(h + 1),
		par: 4,
		strokes: 4,
		putts: h < threePutts ? 3 : 2,
		penalties: 0,
		fir: true,
		gir: true,
	}));
	return {
		id: `r${i}`,
		startedAt: i,
		courseId: "c",
		courseName: "De Pan",
		differential,
		holes,
	};
}

describe("StatsScreen biggest leak", () => {
	beforeEach(() => {
		mockHistory = [nine];
	});

	it("shows no card under 5 finished rounds", async () => {
		mockLeak = {
			rounds: [0, 1, 2, 3].map((i) => leakRound(i, 10 + i, 3)),
			round: null,
		};
		await stats();
		expect(screen.queryByText("Your biggest leak")).toBeNull();
	});

	it("names the leak against the 5 best rounds", async () => {
		mockLeak = {
			rounds: [
				...[0, 1, 2, 3, 4].map((i) => leakRound(i, 10)),
				...[5, 6, 7, 8, 9].map((i) => leakRound(i, 20, 3)),
			],
			round: null,
		};
		await stats();
		expect(screen.getByText("Your biggest leak")).toBeTruthy();
		expect(screen.getByText("3-putts")).toBeTruthy();
		expect(screen.getByText("Last 10 rounds")).toBeTruthy();
		expect(
			screen.getByText("Costs you about 1.5 strokes per round"),
		).toBeTruthy();
		expect(
			screen.getByLabelText(
				"Your biggest leak: 3-putts, 1.5 per round, in your 5 best rounds 0.0. Costs you about 1.5 strokes per round. Open details.",
			),
		).toBeTruthy();
	});

	it("says the game is balanced below half a stroke", async () => {
		mockLeak = {
			rounds: [0, 1, 2, 3, 4, 5].map((i) => leakRound(i, 10 + i)),
			round: null,
		};
		await stats();
		expect(
			screen.getByText("No clear leak: your game is balanced"),
		).toBeTruthy();
	});
});

/** Finished rounds with these differentials, the oldest first as drawn. */
const rounds = (...differentials: number[]): HistoryRow[] =>
	differentials
		.map((differential, i) => ({
			_id: `r${i + 1}`,
			startedAt: Date.UTC(2026, 5, i + 1, 12),
			courseName: `Course ${i + 1}`,
			holeCount: 18,
			differential,
			owner: owner(),
		}))
		.reverse();

describe("StatsScreen handicap trend", () => {
	const chart = () => screen.getByTestId("trend-chart");
	const row = () => within(screen.getByTestId("trend-round"));
	const tap = async (locationX: number) =>
		fireEvent.press(screen.getByTestId("trend-plot"), {
			nativeEvent: { locationX },
		});
	const swipe = async (actionName: string) =>
		fireEvent(chart(), "accessibilityAction", { nativeEvent: { actionName } });

	it("stays hidden below 3 rounds with a differential", async () => {
		mockHistory = [
			...rounds(20, 18),
			{ ...played, holeCount: 18, differential: null, owner: owner() },
		];
		await stats();
		expect(screen.queryByTestId("trend-chart")).toBeNull();
		expect(screen.getByLabelText("2 of 3 rounds")).toBeTruthy();
	});

	it("explains an index below every point with 3 rounds", async () => {
		mockHistory = rounds(20, 18, 19);
		await stats();
		expect(screen.getByText("16.0")).toBeTruthy();
		expect(
			screen.getByText(
				"From your last 3 rounds. Not an official index. With 3 rounds your best round counts, minus 2 strokes.",
			),
		).toBeTruthy();
		expect(chart().props.accessibilityLabel).toBe(
			"Would-be handicap 16.0. Last 3 rounds, 1 counts, best 18.0.",
		);
	});

	it("draws the last 20 of more rounds, 8 of them counting", async () => {
		// The two oldest are the best, and no longer count.
		mockHistory = rounds(5, 6, ...Array.from({ length: 20 }, (_, i) => 30 - i));
		await stats();
		expect(chart().props.accessibilityLabel).toBe(
			"Would-be handicap 14.5. Last 20 rounds, 8 count, best 11.0.",
		);
		// The legend is for the eye: the summary above already says it.
		expect(screen.queryByText("8 count")).toBeNull();
		expect(
			screen.getByText("8 count", { includeHiddenElements: true }),
		).toBeTruthy();
		expect(screen.getByText("20 rounds ago")).toBeTruthy();
	});

	it("selects the latest round, then the one tapped, and opens it", async () => {
		mockHistory = rounds(20, 18, 19, 25);
		await stats();
		expect(row().getByText("Course 4")).toBeTruthy();
		expect(row().getByText("25.0")).toBeTruthy();
		expect(row().getByText(/doesn't count$/)).toBeTruthy();

		// The plot is 318 wide, 26 of it for the ticks: slots of 73.
		await tap(100);
		expect(row().getByText("Course 2")).toBeTruthy();
		expect(row().getByText("18.0")).toBeTruthy();
		expect(row().getByText(/· counts$/)).toBeTruthy();

		await fireEvent.press(screen.getByTestId("trend-round"));
		expect(mockPush).toHaveBeenCalledWith("/rounds/r2");
	});

	// On iOS a text column that stays through the switch keeps its old size. Jest
	// does not lay out views, so this checks that the column is a new view.
	it("lays the round line out again for a new text size, and keeps the selection (APP-1554)", async () => {
		mockHistory = rounds(20, 18, 19, 25);
		const { rerender } = await stats();
		await tap(100);
		const text = () => row().getByText("Course 2").parent;
		const line = screen.getByTestId("trend-round");
		const spoken = line.props.accessibilityLabel;
		let before = text();

		for (const fontScale of [3.571, 1, 3.571, 1]) {
			mockWindow.fontScale = fontScale;
			await rerender(inApp());
			expect(text()).not.toBe(before);
			before = text();
			expect(screen.getByTestId("trend-round")).toBe(line);
			expect(line.props.accessibilityLabel).toBe(spoken);
		}
		expect(line).toHaveStyle({ flexDirection: "row" });
		expect(before).toHaveStyle({ flex: 1 });

		await fireEvent.press(line);
		expect(mockPush.mock.calls).toEqual([["/rounds/r2"]]);
	});

	it("steps through the rounds with VoiceOver and stops at the ends", async () => {
		mockHistory = rounds(20, 18, 19);
		await stats();
		const value = () => chart().props.accessibilityValue.text;
		expect(value()).toMatch(/^Course 3, .*, differential 19.0, doesn't count$/);
		await swipe("increment");
		expect(value()).toMatch(/^Course 3/);
		await swipe("decrement");
		expect(value()).toMatch(/^Course 2, .*, differential 18.0, counts$/);
		await swipe("activate");
		expect(value()).toMatch(/^Course 2/);
		await swipe("decrement");
		await swipe("decrement");
		expect(value()).toMatch(/^Course 1/);
	});

	it("returns to the latest round when a new one is finished", async () => {
		mockHistory = rounds(20, 18, 19);
		const view = await stats();
		await tap(0);
		expect(row().getByText("Course 1")).toBeTruthy();
		mockHistory = rounds(20, 18, 19, 22);
		await view.rerender(inApp());
		expect(row().getByText("Course 4")).toBeTruthy();
	});
});

describe("StatsScreen by par", () => {
	beforeEach(() => {
		mockHistory = [nine];
	});

	it("shows over, on and under par in one spoken summary", async () => {
		mockResults = [
			{ par: 3, strokes: 4 },
			{ par: 4, strokes: 4 },
			{ par: 5, strokes: 4 },
			{ par: 5, strokes: 5 },
		];
		await stats();
		const strip = within(screen.getByTestId("par-strip"));
		for (const text of ["+1.0", "0.0", "−0.5", "−1", "+1", "2 holes"]) {
			expect(strip.getByText(text)).toBeTruthy();
		}
		expect(screen.getByTestId("par-strip").props.accessibilityLabel).toBe(
			"Average score by par. Par 3 average 4.00, +1.0. Par 4 average 4.00, 0.0. Par 5 average 4.50, −0.5.",
		);
	});

	it("keeps a par type without holes as an empty row", async () => {
		mockResults = [
			{ par: 4, strokes: 5 },
			{ par: 5, strokes: null },
		];
		await stats();
		const strip = within(screen.getByTestId("par-strip"));
		expect(strip.getByText("Par 5")).toBeTruthy();
		expect(strip.getAllByText("No holes played yet")).toHaveLength(2);
		expect(strip.getAllByText("0 holes")).toHaveLength(2);
		expect(strip.getAllByText("–")).toHaveLength(2);
		expect(screen.getByTestId("par-strip").props.accessibilityLabel).toContain(
			"Par 5 no holes yet.",
		);
	});

	it("is absent without any scored hole", async () => {
		await stats();
		expect(screen.queryByTestId("par-strip")).toBeNull();
	});

	it("puts the average under the bar with large text", async () => {
		mockWindow.fontScale = 1.5;
		mockResults = [{ par: 4, strokes: 5 }];
		await stats();
		expect(screen.getByText("Average 5.00 · 1 hole")).toBeTruthy();
	});
});

const platform = Platform.OS;
afterEach(() => {
	Platform.OS = platform;
});

it("keeps handicap visible on an empty course/year intersection and clears both filters", async () => {
	Platform.OS = "android";
	mockHistory = [
		{ ...nine, startedAt: Date.now(), courseName: "New" },
		{ ...nine, _id: "old", startedAt: 1, courseName: "Old" },
	];
	await stats();
	const choose = (i: number, event: string) =>
		fireEvent(screen.getAllByTestId("menu")[i], "pressAction", {
			nativeEvent: { event },
		});
	await choose(1, "Old");
	await choose(0, "year");
	expect(screen.getByText("No rounds in this selection")).toBeTruthy();
	expect(screen.getByLabelText("2 of 3 rounds")).toBeTruthy();
	expect(screen.queryByText("Scrambling")).toBeNull();
	await fireEvent.press(screen.getByText("Clear filters"));
	expect(screen.getByText("Scrambling")).toBeTruthy();
	expect(screen.getByText("Sand saves")).toBeTruthy();
	expect(screen.getByText("No direction yet")).toBeTruthy();
});

it("exposes the native menu selection and expansion on android", async () => {
	Platform.OS = "android";
	mockHistory = [nine];
	await stats();
	const button = () => screen.getByLabelText("Period: Last 20 rounds");
	const menu = () => screen.getAllByTestId("menu")[0];
	expect(menu().props.actions[0]).toMatchObject({
		id: "recent",
		state: "on",
	});
	await fireEvent(menu(), "openMenu");
	expect(button().props.accessibilityState?.expanded).toBe(true);
	await fireEvent(menu(), "closeMenu");
	expect(button().props.accessibilityState?.expanded).toBe(false);
});

it("names the SwiftUI filter menus on iOS and hides the pill inside them", async () => {
	Platform.OS = "ios";
	mockHistory = [
		{ ...nine, startedAt: Date.now(), courseName: "New" },
		{ ...nine, _id: "old", startedAt: 1, courseName: "Old" },
	];
	await stats();
	const menus = () => screen.getAllByTestId("swift-menu");
	const names = () =>
		menus().map((m) =>
			(m.props.modifiers as { $type: string; label?: string; value?: string }[])
				.map((x) => x.label ?? x.value)
				.join(": "),
		);
	expect(names()).toEqual(["Period: Last 20 rounds", "Course: All courses"]);
	// The pill is only the look; VoiceOver reads the native menu button.
	expect(screen.queryByLabelText("Period: Last 20 rounds")).toBeNull();
	expect(screen.queryByText("Last 20 rounds")).toBeNull();
	expect(
		screen.getByText("Last 20 rounds", { includeHiddenElements: true }),
	).toBeTruthy();
	const toggle = (label: string) =>
		screen
			.getAllByTestId("swift-toggle", { includeHiddenElements: true })
			.find((t) => t.props.accessibilityLabel === label);
	expect(toggle("Last 20 rounds")?.props.accessibilityState).toEqual({
		checked: true,
	});
	await fireEvent(toggle("Old · 1 round") as never, "isOnChange");
	expect(names()[1]).toBe("Course: Old");
	await fireEvent.press(screen.getByRole("button", { name: "Clear filters" }));
	expect(names()).toEqual(["Period: Last 20 rounds", "Course: All courses"]);
});
