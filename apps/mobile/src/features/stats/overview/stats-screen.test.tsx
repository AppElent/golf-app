import type { LeakHole, LeakRound } from "@fairway/core/leak";
import { render, screen } from "@testing-library/react-native";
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

let mockHistory: {
	holeCount: number;
	differential: number | null;
	owner: Owner;
}[] = [];
let mockResults: { par: number; strokes: number | null }[] = [];
let mockLeak: { rounds: LeakRound[]; round: null } = {
	rounds: [],
	round: null,
};

jest.mock("../../../convex/api", () => ({
	api: {
		rounds: {
			history: "history",
			holeResults: "holeResults",
			leakRounds: "leakRounds",
		},
		clubs: { list: "clubs" },
		shots: { mine: "shots" },
	},
}));
jest.mock("../../../convex/query-cache", () => ({
	useQuery: (query: string) =>
		({
			history: mockHistory,
			holeResults: mockResults,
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
	useRouter: () => ({ navigate: jest.fn(), push: jest.fn() }),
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

/** A 9-hole round with every stat recorded. */
const nine = {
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

const stats = () =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<StatsScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);

beforeEach(() => {
	mockHistory = [];
	mockResults = [];
	mockLeak = { rounds: [], round: null };
});

describe("StatsScreen on sparse data", () => {
	it("shows the empty state without rounds", async () => {
		await stats();
		expect(screen.getByText("No stats yet")).toBeTruthy();
	});

	it("hides every average of an 18-hole round without owner scores", async () => {
		mockHistory = [{ holeCount: 18, differential: null, owner: owner() }];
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

	it("separates 9 and 18-hole rounds and buckets an albatross", async () => {
		mockHistory = [
			{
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
