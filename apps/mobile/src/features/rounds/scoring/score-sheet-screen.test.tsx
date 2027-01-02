import {
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react-native";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { type OutboxApi, OutboxContext } from "../outbox/outbox-context";
import { useActiveRound } from "../use-active-round";
import { ScoreSheetScreen } from "./score-sheet-screen";

const mockSaveHole = jest.fn((_args: unknown) => Promise.resolve());
const mockRouter = { back: jest.fn(), replace: jest.fn() };
let mockHole = "0";

const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));

jest.mock("convex/react", () => ({ useMutation: () => mockSaveHole }));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("../use-active-round", () => ({ useActiveRound: jest.fn() }));
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: jest.fn(),
	useQuery: () => undefined,
}));
jest.mock("../../profile/use-units", () => ({ useUnits: () => "meters" }));
let mockStartingClub: string | undefined = "Driver";
let mockStartingClubMarked = false;
jest.mock("./use-tee-club", () => ({
	useTeeClub: () => ({
		startingClub: mockStartingClub,
		startingClubMarked: mockStartingClubMarked,
		bag: [],
	}),
}));
jest.mock("./use-finish-round", () => ({
	useFinishRound: () => ({ pending: false, error: null }),
}));
jest.mock("../../../ui/nav-header", () => ({ NavHeader: () => null }));
jest.mock("expo-router", () => {
	const { Pressable, Text } =
		jest.requireActual<typeof import("react-native")>("react-native");
	const Toolbar = ({ children }: { children: ReactNode }) => children;
	Toolbar.Button = ({
		children,
		onPress,
	}: {
		children: string;
		onPress: () => void;
	}) => (
		<Pressable accessibilityRole="button" onPress={onPress}>
			<Text>{children}</Text>
		</Pressable>
	);
	return {
		Stack: {
			// The native header draws its title from the options.
			Screen: ({ options }: { options: { headerTitle: () => ReactNode } }) =>
				options.headerTitle(),
			Toolbar,
		},
		useIsFocused: () => true,
		useLocalSearchParams: () => ({ hole: mockHole }),
		useRouter: () => mockRouter,
	};
});
jest.mock("expo-router/react-navigation", () => ({
	useHeaderHeight: () => 70,
}));

type Stored = {
	revision?: number;
	operationId?: string;
	strokes?: number;
	putts?: number;
	penalties?: number;
	nr?: boolean;
	teeClub?: string;
};

/** The round as Convex has it now, with the owner's score on hole 1. */
function stored(own?: Stored, par = 4) {
	jest.mocked(useActiveRound).mockReturnValue({
		round: {
			_id: "round",
			format: "stroke",
			currentHoleIndex: 1,
			players: [{ name: "Eric" }],
		},
		holes: [1, 2, 3].map((n) => ({ ref: String(n), par, strokeIndex: n })),
		scores: own ? [{ holeIndex: 0, playerIndex: 0, ...own }] : [],
	} as unknown as ReturnType<typeof useActiveRound>);
}

const sheet = () => (
	<AppearanceProvider>
		<LocaleProvider>
			<ScoreSheetScreen />
		</LocaleProvider>
	</AppearanceProvider>
);

/** Opens the sheet on `before`; another device then stores `after`. */
async function openWhile(before: Stored | undefined, after?: Stored) {
	stored(before);
	const { rerender } = await render(sheet());
	stored(after);
	await rerender(sheet());
}

async function savedScores() {
	await fireEvent.press(screen.getByRole("button", { name: "Save" }));
	expect(mockSaveHole).toHaveBeenCalledTimes(1);
	return mockSaveHole.mock.calls[0][0] as { scores: unknown[] };
}

beforeEach(() => {
	mockSaveHole.mockClear();
	mockRouter.back.mockClear();
	mockRouter.replace.mockClear();
	mockHole = "0";
	mockWindow.fontScale = 1;
	mockStartingClub = "Driver";
	mockStartingClubMarked = false;
});

describe("another device scoring the owner while the sheet is open (APP-916)", () => {
	it.each([
		["changed a score", { strokes: 4 }, { strokes: 6, putts: 2, penalties: 1 }],
		["picked up", { strokes: 4 }, { strokes: 4, nr: true }],
		["scored first", undefined, { strokes: 6, putts: 2 }],
	])("keeps what it stored when it %s", async (_, before, after) => {
		await openWhile(before, after);
		expect(await savedScores()).toMatchObject({ scores: [] });
	});

	it("shows what it stored", async () => {
		await openWhile({ strokes: 4 }, { strokes: 6 });
		expect(screen.getByLabelText("Strokes: 6")).toBeTruthy();
	});

	it("saves a card changed here", async () => {
		await openWhile({ strokes: 4 }, { strokes: 6 });
		await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
		expect(await savedScores()).toMatchObject({
			scores: [{ playerIndex: 0, strokes: 5 }],
		});
	});
});

describe("another device changing another field of a card touched here (APP-924)", () => {
	it("saves the putts tapped here without the strokes stored there", async () => {
		await openWhile({ strokes: 4 }, { strokes: 6 });
		await fireEvent.press(
			screen.getByRole("button", { name: "Increase Putts" }),
		);
		const { scores } = await savedScores();
		expect(scores).toEqual([{ playerIndex: 0, putts: 2, gir: false }]);
	});

	it("keeps the putts stored there when the strokes change here", async () => {
		await openWhile({ strokes: 4 }, { strokes: 4, putts: 3 });
		await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
		const { scores } = await savedScores();
		// GIR follows the stored putts: 5 strokes, 3 putts on a par 4.
		expect(scores).toEqual([
			{ playerIndex: 0, strokes: 5, nr: false, gir: true },
		]);
	});
});

it("saves a draft with the revision its row had when the edit began (APP-1244)", async () => {
	const outbox = {
		account: "u1",
		entries: [],
		connected: false,
		queueing: true,
		sending: false,
		synced: false,
		justSettled: null,
		admit: jest.fn((_entry: unknown) => ({ live: false, id: "q1" })),
		release: jest.fn(),
		pickClub: jest.fn((): "pending" | string | null => "pending"),
		tellConflicts: jest.fn(),
		settle: jest.fn(() => true),
	} satisfies OutboxApi;
	const withOutbox = () => (
		<OutboxContext.Provider value={outbox}>{sheet()}</OutboxContext.Provider>
	);
	stored({ strokes: 4, revision: 1 });
	const { rerender } = await render(withOutbox());
	await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
	// Another device stores a newer score while the edit is open.
	stored({ strokes: 6, revision: 2 });
	await rerender(withOutbox());
	await fireEvent.press(screen.getByRole("button", { name: "Save" }));
	// Read at 1: the server keeps the newer score and the golfer is told.
	expect(outbox.admit).toHaveBeenCalledWith(
		expect.objectContaining({
			args: expect.objectContaining({
				scores: [expect.objectContaining({ strokes: 5, revision: 1 })],
			}),
		}),
	);
});

it("saves the starting par of an untouched hole without a result", async () => {
	await openWhile(undefined);
	// Marked, so a first score another device stored meanwhile stays (APP-925).
	expect(await savedScores()).toMatchObject({
		scores: [{ playerIndex: 0, startingPar: true, strokes: 4 }],
	});
});

it("saves the starting par over a row without a result", async () => {
	await openWhile({ putts: 2, nr: false }, { putts: 2, nr: false });
	// The putts stored there stay: only the starting par is written.
	const { scores } = await savedScores();
	expect(scores).toEqual([
		{
			playerIndex: 0,
			startingPar: true,
			strokes: 4,
			nr: false,
			teeClub: "Driver",
			teeClubDefault: true,
			teeClubId: null,
			gir: true,
		},
	]);
});

it("saves a par tapped here as entered, not as the starting par (APP-925)", async () => {
	await openWhile(undefined);
	await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
	await fireEvent.press(screen.getByRole("radio", { name: "4, Par" }));
	const { scores } = await savedScores();
	expect(scores).toEqual([
		{
			playerIndex: 0,
			strokes: 4,
			nr: false,
			teeClub: "Driver",
			teeClubDefault: true,
			teeClubId: null,
		},
	]);
});

it("saves the club of the tee shot marked on the hole as chosen (APP-2344)", async () => {
	mockStartingClubMarked = true;
	await openWhile(undefined);
	await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
	const { scores } = await savedScores();
	expect(scores).toEqual([
		{
			playerIndex: 0,
			strokes: 5,
			nr: false,
			teeClub: "Driver",
			teeClubDefault: null,
			teeClubId: null,
		},
	]);
});

it("keeps the club shown when the golfer touched their card before history arrived (APP-1320)", async () => {
	stored(undefined);
	const { rerender } = await render(sheet());
	await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
	// The tee club history lands after the first tap.
	mockStartingClub = "3 wood";
	await rerender(sheet());
	const { scores } = await savedScores();
	expect(scores).toEqual([
		{
			playerIndex: 0,
			strokes: 5,
			nr: false,
			teeClub: "Driver",
			teeClubDefault: true,
			teeClubId: null,
		},
	]);
});

it("never sends a held starting club over a result stored after the first touch (APP-1320)", async () => {
	stored(undefined);
	const { rerender } = await render(sheet());
	await fireEvent.press(screen.getByRole("button", { name: "Increase Putts" }));
	// Another device saves the hole with its own club.
	stored({ strokes: 5, teeClub: "3w", revision: 1 });
	await rerender(sheet());
	const { scores } = await savedScores();
	// Only the putts touched here, never the held club.
	expect(scores).toEqual([{ playerIndex: 0, putts: 2, gir: false }]);
});

it("holds no club touched before the starting club has loaded (APP-2262)", async () => {
	mockStartingClub = undefined;
	stored(undefined);
	const { rerender } = await render(sheet());
	await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
	// The golfer's own bag lands after the first tap.
	mockStartingClub = "1W";
	await rerender(sheet());
	const { scores } = await savedScores();
	expect(scores).toEqual([
		{
			playerIndex: 0,
			strokes: 5,
			nr: false,
			teeClub: "1W",
			teeClubDefault: true,
			teeClubId: null,
		},
	]);
});

it("follows a late starting club until the card is touched (APP-1320)", async () => {
	stored(undefined);
	const { rerender } = await render(sheet());
	mockStartingClub = "3 wood";
	await rerender(sheet());
	expect(await savedScores()).toMatchObject({
		scores: [{ playerIndex: 0, startingPar: true, teeClub: "3 wood" }],
	});
});

describe("the tee club pill (APP-2345)", () => {
	// On iOS the SwiftUI menu carries the name; the pill is only its look.
	const shown = (text: string) =>
		screen.queryAllByText(text, { includeHiddenElements: true });

	it("says it is the tee club on a par 4", async () => {
		stored(undefined);
		await render(sheet());
		expect(shown("Tee club")).toHaveLength(1);
		expect(shown("Driver")).toHaveLength(1);
	});

	it("shows no tee club on a par 3", async () => {
		stored(undefined, 3);
		await render(sheet());
		expect(shown("Tee club")).toHaveLength(0);
		expect(shown("Driver")).toHaveLength(0);
	});
});

describe("a round started on hole 10 (APP-914)", () => {
	const holes = Array.from({ length: 18 }, (_, i) => ({
		ref: String(i + 1),
		par: 4,
		strokeIndex: i + 1,
	}));
	/** The owner's scores on these holes, entered in this order. */
	function playing(order: readonly number[], holeIndex: number) {
		mockHole = String(holeIndex);
		jest.mocked(useActiveRound).mockReturnValue({
			round: {
				_id: "round",
				format: "stroke",
				currentHoleIndex: holeIndex,
				players: [{ name: "Eric" }],
			},
			holes,
			scores: order.map((hole, i) => ({
				holeIndex: hole,
				playerIndex: 0,
				strokes: 4,
				_creationTime: 1000 + i,
			})),
		} as unknown as ReturnType<typeof useActiveRound>);
	}
	const front9 = [0, 1, 2, 3, 4, 5, 6, 7, 8];
	const back9 = [9, 10, 11, 12, 13, 14, 15, 16, 17];

	it("plays hole 1 after hole 18", async () => {
		playing(back9.slice(0, -1), 17);
		await render(sheet());
		expect(await savedScores()).toMatchObject({ holeIndex: 17, advanceTo: 0 });
		expect(mockRouter.replace).not.toHaveBeenCalled();
		expect(mockRouter.back).toHaveBeenCalled();
	});

	it("ends the round after hole 9", async () => {
		playing([...back9, ...front9.slice(0, -1)], 8);
		await render(sheet());
		const saved = await savedScores();
		expect(saved).toMatchObject({ holeIndex: 8 });
		expect(saved).not.toHaveProperty("advanceTo");
		expect(mockRouter.replace).toHaveBeenCalledWith("/scorecard");
	});

	it("still ends a round started on hole 1 after hole 18", async () => {
		playing([...front9, ...back9.slice(0, -1)], 17);
		await render(sheet());
		expect(await savedScores()).not.toHaveProperty("advanceTo");
		expect(mockRouter.replace).toHaveBeenCalledWith("/scorecard");
	});
});

describe("the owner card at large text (APP-1490)", () => {
	// The iOS text sizes as `fontScale`.
	const XXX_LARGE = 1.353;
	const FIRST_ACCESSIBILITY = 1.786;

	/** A match against one guest, so the sheet has a flight to scroll. */
	function match() {
		jest.mocked(useActiveRound).mockReturnValue({
			round: {
				_id: "round",
				format: "match",
				currentHoleIndex: 0,
				players: [{ name: "Alexander" }, { name: "Guest" }],
			},
			holes: [1, 2, 3].map((n) => ({
				ref: String(n),
				par: 4,
				strokeIndex: n,
			})),
			scores: [],
		} as unknown as ReturnType<typeof useActiveRound>);
	}

	function scrolls(label: string) {
		let node = screen.getByLabelText(label).parent;
		while (node && node.type !== "RCTScrollView") node = node.parent;
		return node !== null;
	}

	it.each([
		["the default size", 1, false],
		["xxxLarge", XXX_LARGE, false],
		["the first accessibility size", FIRST_ACCESSIBILITY, true],
	])("at %s", async (_, fontScale, expected) => {
		mockWindow.fontScale = fontScale;
		match();
		await render(sheet());
		expect(scrolls("Strokes: 4")).toBe(expected);
		expect(scrolls("Putts: –")).toBe(expected);
		expect(scrolls("Guest: 4")).toBe(true);
		// The name and the result wrap instead of being cut.
		expect(screen.getByText("Alexander").props.numberOfLines).toBeUndefined();
		expect(screen.getByText("Par").props.numberOfLines).toBeUndefined();
	});

	// The native sheet makes the ScrollView too tall by the navigation bar.
	it("keeps the last row above the bottom of the sheet", async () => {
		match();
		const { container } = await render(sheet());
		const [scroll] = container.queryAll(
			(node) => node.type === "RCTScrollView",
		);
		const content = StyleSheet.flatten(scroll.props.contentContainerStyle);
		expect(content.paddingBottom).toBeGreaterThan(70);
	});

	describe("a text size change with the sheet open (APP-1520)", () => {
		const EXTRA_LARGE = 1.118;

		// On iOS the text of an open sheet only takes the new size when it is
		// drawn again.
		it.each([
			["xxxLarge", XXX_LARGE],
			["the first accessibility size", FIRST_ACCESSIBILITY],
		])("redraws the text at %s", async (_, fontScale) => {
			match();
			const { rerender } = await render(sheet());
			const texts = () =>
				["Hole 1", "Alexander", "Par", "FLIGHT", "Guest"].map((text) =>
					screen.getByText(text),
				);
			const before = texts();
			await rerender(sheet());
			for (const [i, text] of texts().entries()) expect(text).toBe(before[i]);

			mockWindow.fontScale = fontScale;
			await rerender(sheet());
			for (const [i, text] of texts().entries())
				expect(text).not.toBe(before[i]);
		});

		it("keeps unsaved scores, putts and an open player row", async () => {
			match();
			const { rerender } = await render(sheet());
			await fireEvent.press(
				screen.getByRole("radio", { name: "6, Double bogey" }),
			);
			await fireEvent.press(
				screen.getByRole("button", { name: "Increase Putts" }),
			);
			await fireEvent.press(screen.getByRole("radio", { name: "Guest: 5" }));
			await fireEvent.press(
				screen.getByRole("button", {
					name: "Other score or picked up for Guest",
				}),
			);
			for (const [fontScale, ownerScrolls] of [
				[XXX_LARGE, false],
				[FIRST_ACCESSIBILITY, true],
				[EXTRA_LARGE, false],
				[1, false],
			] as const) {
				mockWindow.fontScale = fontScale;
				await rerender(sheet());
				expect(scrolls("Strokes: 6")).toBe(ownerScrolls);
				expect(
					screen.getByRole("switch", { name: "Guest: Picked up" }),
				).toBeTruthy();
			}
			expect(await savedScores()).toMatchObject({
				scores: [
					{ playerIndex: 0, strokes: 6, putts: 2 },
					{ playerIndex: 1, strokes: 5 },
				],
			});
		});
	});

	// Jest does not lay out text, so the native layout event is played back.
	const layout = (over: object) => ({
		nativeEvent: { layout: { x: 0, y: 0, width: 211, height: 24, ...over } },
	});

	describe.each([
		["the default size", 1],
		["xxxLarge", XXX_LARGE],
	])("a long result at %s (APP-1519)", (_, fontScale) => {
		beforeEach(async () => {
			mockWindow.fontScale = fontScale;
			match();
			await render(sheet());
		});

		const room = () =>
			within(screen.getByTestId("result-room"))
				.getAllByText(/./, { includeHiddenElements: true })
				.map((text) => text.props.children);

		it("takes a line of its own instead of cutting the name", async () => {
			await fireEvent.press(
				screen.getByRole("radio", { name: "6, Double bogey" }),
			);
			const name = screen.getByText("Alexander");
			const result = screen.getByText("Double bogey");
			expect(name.props.numberOfLines).toBeUndefined();
			expect(result.props.numberOfLines).toBeUndefined();
			expect(StyleSheet.flatten(name.parent?.props.style).flexWrap).toBe(
				"wrap",
			);
		});

		it("keeps the room of the longest result for every score", async () => {
			expect(room()).toEqual(["Double bogey", "Par"]);
			for (const n of [
				"3, Birdie",
				"5, Bogey",
				"6, Double bogey",
				"7, Triple bogey",
			]) {
				await fireEvent.press(screen.getByRole("radio", { name: n }));
				expect(room()[0]).toBe("Double bogey");
			}
			await fireEvent(screen.getByLabelText("Strokes: 7"), "longPress");
			expect(room()).toEqual(["Double bogey", "Picked up"]);
		});

		it("is compact until the result turns out to fit beside the name", async () => {
			// Too tall at first, and the sheet would think no player fits under it.
			const heroMargin = () =>
				StyleSheet.flatten(
					within(screen.getByLabelText("Strokes: 4")).getByText("4").props
						.style,
				).marginBottom;
			expect(heroMargin()).toBeLessThan(0);
			await fireEvent(
				screen.getByTestId("result-room"),
				"layout",
				layout({ x: 90 }),
			);
			expect(heroMargin()).toBeUndefined();
			await fireEvent(
				screen.getByTestId("result-room"),
				"layout",
				layout({ x: 0 }),
			);
			expect(heroMargin()).toBeLessThan(0);
		});

		it("scrolls the owner card once no other player fits under it", async () => {
			const flight = () =>
				screen.container.queryAll((node) => node.type === "RCTScrollView")[0];
			await fireEvent(flight(), "layout", layout({ height: 64 }));
			expect(scrolls("Putts: –")).toBe(false);
			await fireEvent(flight(), "layout", layout({ height: 63 }));
			expect(scrolls("Putts: –")).toBe(true);
			// It then has the whole sheet, and stays that way.
			await fireEvent(flight(), "layout", layout({ height: 577 }));
			expect(scrolls("Putts: –")).toBe(true);
		});
	});
});

it("offers an optional direction only for a missed green and toggles it off", async () => {
	const score = { strokes: 5, putts: 2 };
	await openWhile(score, score);
	const short = () =>
		screen.getByRole("radio", { name: "Green missed, Short" });
	await fireEvent.press(short());
	expect(short()).toBeChecked();
	await fireEvent.press(short());
	expect(short()).not.toBeChecked();
	await fireEvent.press(
		screen.getByRole("radio", { name: "Green missed, Long" }),
	);
	expect((await savedScores()).scores).toEqual([
		{ playerIndex: 0, girMiss: "long" },
	]);
});
it("hides the direction on a hit or without putts", async () => {
	await openWhile({ strokes: 4 }, { strokes: 4, putts: 2 });
	expect(
		screen.queryByRole("radio", { name: "Green missed, Short" }),
	).toBeNull();
	await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
	expect(
		screen.getByRole("radio", { name: "Green missed, Short" }),
	).toBeTruthy();
});

it("saves a draft begun over a queued save naming that save, so its conflict wins (APP-2146)", async () => {
	const outbox = {
		account: "u1",
		entries: [],
		connected: false,
		queueing: true,
		sending: false,
		synced: false,
		justSettled: null,
		admit: jest.fn((_entry: unknown) => ({ live: false, id: "q2" })),
		release: jest.fn(),
		pickClub: jest.fn((): "pending" | string | null => "pending"),
		tellConflicts: jest.fn(),
		settle: jest.fn(() => true),
	} satisfies OutboxApi;
	const withOutbox = () => (
		<OutboxContext.Provider value={outbox}>{sheet()}</OutboxContext.Provider>
	);
	// The row as the outbox draws it: a queued save of 4 over revision 0.
	stored({ strokes: 4, revision: 1, operationId: "phone:q1" });
	const { rerender } = await render(withOutbox());
	await fireEvent.press(screen.getByRole("radio", { name: "5, Bogey" }));
	// The queued save lost to another device's 6, also revision 1.
	stored({ strokes: 6, revision: 1 });
	await rerender(withOutbox());
	await fireEvent.press(screen.getByRole("button", { name: "Save" }));
	// Same revision by chance: the save names phone:q1, so the server keeps
	// the 6 and the golfer is told instead of it being overwritten.
	expect(outbox.admit).toHaveBeenCalledWith(
		expect.objectContaining({
			args: expect.objectContaining({
				scores: [
					expect.objectContaining({
						strokes: 5,
						revision: 1,
						readOperationId: "phone:q1",
					}),
				],
			}),
		}),
	);
});
