import {
	act,
	fireEvent,
	render,
	renderHook,
	screen,
	within,
} from "@testing-library/react-native";
import type { Id } from "../../../convex/api";
import { LocaleProvider } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { AppearanceProvider } from "../../../theme";
import { useAbandonRound } from "../../rounds/use-abandon-round";
import type { ActiveRound } from "../../rounds/use-active-round";
import { HomeSummaryScreen } from "./home-summary-screen";

/** A window that can take large text. */
const mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
	__esModule: true,
	default: () => mockWindow,
}));
const mockPush = jest.fn();
const mockAbandon = jest.fn(
	(_args: unknown): Promise<void> => Promise.resolve(),
);
const mockConfirm = jest.fn(
	async (_options: { alternative: { onPress: () => void } }) => true,
);
const mockToastError = jest.fn();
const mockEndSimulation = jest.fn();
let mockActive: ActiveRound | null;

jest.mock("../../../convex/api", () => ({
	api: {
		rounds: { history: "history", abandon: "abandon", detail: "detail" },
		settings: { get: "settings" },
		clubs: { list: "clubs" },
		courses: { list: "courses" },
	},
}));
const queries = (): Record<string, unknown> => ({
	history: [],
	settings: { handicapIndex: 11.5, homeCourseId: null },
	clubs: [{ _id: "driver" }],
	courses: [],
});
let mockQueries = queries();
jest.mock("../../../convex/query-cache", () => ({
	useQuery: (query: string) => mockQueries[query],
	useLiveQuery: (query: string) => mockQueries[query],
}));
// Home never asks for location; the tests have none.
jest.mock("../../location/position/use-current-position", () => ({
	useCurrentPosition: () => ({ state: { status: "unavailable" } }),
}));
// The Lock Screen's hole card, left by an earlier launch.
const mockEndCard = jest.fn(async () => {});
jest.mock("../../live/hole/hole-activity", () => ({
	__esModule: true,
	default: { getInstances: () => [{ end: mockEndCard }] },
}));
jest.mock("../../../monitoring/report", () => ({
	reportLiveCardRefused: jest.fn(),
}));
jest.mock("convex/react", () => ({ useMutation: () => mockAbandon }));
jest.mock("expo-router", () => ({
	useRouter: () => ({ navigate: jest.fn(), push: mockPush }),
	useNavigation: () => ({ isFocused: () => true }),
	useIsFocused: () => true,
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: mockToastError }),
}));
// The sheet after an update has its own tests.
jest.mock("../../profile/whats-new/use-announce-release", () => ({
	useAnnounceRelease: () => {},
}));
jest.mock("../../../updates/use-app-update", () => ({
	useAppUpdate: () => ({ ready: false, restart: jest.fn() }),
}));
// The React Native drawing of the rows: the SwiftUI one has no queryable text.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("../../rounds/use-active-round", () => ({
	useActiveRound: () => mockActive,
}));
jest.mock("../../simulation/mode/use-end-simulation", () => ({
	useEndSimulation: () => mockEndSimulation,
}));

const round = (simulated = false) =>
	({
		round: { _id: "round", currentHoleIndex: 1, simulated },
		course: { name: "De Oosterhoutse" },
		holes: [1, 2, 3].map((n) => ({ ref: String(n), par: 4, strokeIndex: n })),
		scores: [{ holeIndex: 0, playerIndex: 0, strokes: 5 }],
	}) as unknown as ActiveRound;

const inApp = () => (
	<AppearanceProvider>
		<LocaleProvider>
			<HomeSummaryScreen />
		</LocaleProvider>
	</AppearanceProvider>
);
const home = (fontScale: number) => {
	mockWindow.fontScale = fontScale;
	return render(inApp());
};
const card = () => screen.getByRole("button", { name: /De Oosterhoutse/ });
const textColumn = () => within(card()).getByText("De Oosterhoutse").parent;

beforeEach(() => {
	jest.clearAllMocks();
	mockQueries = queries();
	mockActive = round();
	mockConfirm.mockResolvedValue(true);
});

describe("the round in progress on Home (APP-1474)", () => {
	it("keeps Resume beside the text at the default size", async () => {
		await home(1);
		expect(card()).toHaveStyle({ flexDirection: "row", alignItems: "center" });
		expect(textColumn()).toHaveStyle({ flex: 1 });
	});

	// 1.35 is where the card stacks; 3.571 is the largest iOS text size.
	it.each([1.35, 3.571])(
		"puts Resume under the text at font scale %d",
		async (fontScale) => {
			await home(fontScale);
			expect(card()).toHaveStyle({
				flexDirection: "column",
				alignItems: "stretch",
			});
			expect(textColumn()).not.toHaveStyle({ flex: 1 });
			for (const text of [
				"In progress · 1/3 · +1",
				"De Oosterhoutse",
				"On hole 2",
				"Resume",
			]) {
				// No line limit: the text wraps instead of being cut off.
				expect(
					within(card()).getByText(text).props.numberOfLines,
				).toBeUndefined();
			}
			await fireEvent.press(card());
			expect(mockPush).toHaveBeenCalledWith("/play");
		},
	);

	it("stacks a simulated round too", async () => {
		mockActive = round(true);
		await home(3.571);
		expect(card()).toHaveStyle({ flexDirection: "column" });
		expect(within(card()).getByText("Simulation — not saved")).toBeTruthy();
	});
});

// On iOS a text column that stays through the switch keeps its old size, and
// pushes Resume off the card. Jest does not lay out views, so this checks that
// the column is a new view each time the layout switches.
describe("a text size change with Home open (APP-1549)", () => {
	// 3.571 is the largest iOS text size, 1.786 the first accessibility size.
	it.each([3.571, 1.786])(
		"lays the card out again at font scale %d and back, twice",
		async (large) => {
			const { rerender } = await home(1);
			const openCard = card();
			const openHome = screen.getByTestId("home-summary");
			let before = textColumn();

			for (const fontScale of [large, 1, large, 1]) {
				mockWindow.fontScale = fontScale;
				await rerender(inApp());
				expect(textColumn()).not.toBe(before);
				before = textColumn();
				// The same card and list: focus and scroll position stay.
				expect(card()).toBe(openCard);
				expect(screen.getByTestId("home-summary")).toBe(openHome);
			}

			expect(card()).toHaveStyle({ flexDirection: "row" });
			expect(textColumn()).toHaveStyle({ flex: 1 });
			expect(within(card()).getByText("Resume")).toBeTruthy();
			await fireEvent.press(card());
			expect(mockPush.mock.calls).toEqual([["/play"]]);
		},
	);

	it("keeps the text column at extra large, where the card stays a row", async () => {
		const { rerender } = await home(1);
		const before = textColumn();
		for (const fontScale of [1.118, 1]) {
			mockWindow.fontScale = fontScale;
			await rerender(inApp());
			expect(textColumn()).toBe(before);
		}
	});
});

describe("the card's VoiceOver label (APP-1484)", () => {
	afterEach(() => writePreference(PREFERENCE_KEYS.locale, "en"));

	it.each([
		[
			"en",
			"real",
			"In progress, 1 of 3 holes scored, +1. De Oosterhoutse. On hole 2",
		],
		[
			"en",
			"simulated",
			"Simulation — not saved. In progress, 1 of 3 holes scored, +1. De Oosterhoutse. On hole 2",
		],
		[
			"nl",
			"real",
			"Bezig, 1 van 3 holes gescoord, +1. De Oosterhoutse. Op hole 2",
		],
		[
			"nl",
			"simulated",
			"Simulatie — niet opgeslagen. Bezig, 1 van 3 holes gescoord, +1. De Oosterhoutse. Op hole 2",
		],
	])("reads the card in %s for a %s round", async (locale, kind, label) => {
		writePreference(PREFERENCE_KEYS.locale, locale);
		mockActive = round(kind === "simulated");
		await home(1);
		expect(card()).toHaveAccessibleName(label);
		await fireEvent.press(card());
		expect(mockPush.mock.calls).toEqual([["/play"]]);
	});
});

describe("stopping the round from Home (APP-1457)", () => {
	const startNew = () =>
		fireEvent.press(screen.getByRole("button", { name: "Start a new round" }));

	it.each([
		["real", false],
		["simulated", true],
	])(
		"does not resume a %s round that is being stopped",
		async (_, simulated) => {
			mockActive = round(simulated);
			let finish = () => {};
			mockAbandon.mockReturnValueOnce(
				new Promise((resolve) => {
					finish = resolve;
				}),
			);
			await home(1);
			await startNew();
			expect(mockAbandon).toHaveBeenCalledWith({ roundId: "round" });
			expect(mockEndCard).toHaveBeenCalledWith("immediate");
			expect(card()).toBeDisabled();
			await fireEvent.press(card());
			expect(mockPush).not.toHaveBeenCalled();

			await act(async () => finish());
			expect(mockPush.mock.calls).toEqual([["/courses"]]);
			expect(mockEndSimulation).toHaveBeenCalledTimes(simulated ? 1 : 0);
		},
	);

	it.each([
		["real", false],
		["simulated", true],
	])("resumes a %s round again after a failed stop", async (_, simulated) => {
		mockActive = round(simulated);
		mockAbandon.mockRejectedValueOnce(new Error("offline"));
		await home(1);
		await startNew();
		expect(mockToastError).toHaveBeenCalledTimes(1);
		expect(mockPush).not.toHaveBeenCalled();
		expect(card()).toBeEnabled();
		await fireEvent.press(card());
		expect(mockPush.mock.calls).toEqual([["/play"]]);
	});

	it("says in its own words that stopping failed (APP-1456)", async () => {
		mockAbandon.mockRejectedValueOnce(
			new Error(
				"[CONVEX M(rounds:abandon)] [Request ID: 1] Server Error\nUncaught Error: Round not found.",
			),
		);
		await home(1);
		await startNew();
		expect(mockToastError.mock.calls).toEqual([
			["Could not discard the round."],
		]);
	});

	it("resumes from the card when no stop is running", async () => {
		await home(1);
		expect(card()).toBeEnabled();
		await fireEvent.press(card());
		expect(mockPush.mock.calls).toEqual([["/play"]]);
		expect(mockAbandon).not.toHaveBeenCalled();
	});

	it("resumes from the confirmation, without stopping", async () => {
		mockConfirm.mockImplementationOnce(async ({ alternative }) => {
			alternative.onPress();
			return false;
		});
		await home(1);
		await startNew();
		expect(mockPush.mock.calls).toEqual([["/play"]]);
		expect(mockAbandon).not.toHaveBeenCalled();
		expect(mockEndCard).not.toHaveBeenCalled();
		expect(card()).toBeEnabled();
	});
});

describe('a stop started on "Round in progress" (APP-1523)', () => {
	const startNew = () =>
		screen.getByRole("button", { name: "Start a new round" });

	/** Opens Home with a stop running that a screen now gone has started. */
	async function homeWhileStopping(roundId: string) {
		let succeed = () => {};
		let fail = (_error: Error) => {};
		mockAbandon.mockReturnValueOnce(
			new Promise((resolve, reject) => {
				succeed = resolve;
				fail = reject;
			}),
		);
		const elsewhere = await renderHook(() => useAbandonRound());
		const abandon = elsewhere.result.current;
		await elsewhere.unmount();
		await home(1);
		expect(card()).toBeEnabled();
		let stop: Promise<unknown> = Promise.resolve();
		await act(async () => {
			stop = abandon({ roundId: roundId as Id<"rounds"> }).catch(() => {});
		});
		return {
			succeed: () =>
				act(async () => {
					succeed();
					await stop;
				}),
			fail: () =>
				act(async () => {
					fail(new Error("offline"));
					await stop;
				}),
		};
	}

	it("holds the card and the button until the stop fails", async () => {
		const stop = await homeWhileStopping("round");
		expect(card()).toBeDisabled();
		await fireEvent.press(card());
		expect(startNew()).toBeBusy();
		await fireEvent.press(startNew());
		expect(mockConfirm).not.toHaveBeenCalled();
		expect(mockPush).not.toHaveBeenCalled();
		expect(mockAbandon).toHaveBeenCalledTimes(1);

		await stop.fail();
		expect(startNew()).not.toBeBusy();
		expect(card()).toBeEnabled();
		await fireEvent.press(card());
		expect(mockPush.mock.calls).toEqual([["/play"]]);
	});

	it("stays on Home and offers a round once the stop succeeds", async () => {
		const stop = await homeWhileStopping("round");
		mockActive = null;
		await stop.succeed();
		expect(
			screen.queryByRole("button", { name: /De Oosterhoutse/ }),
		).toBeNull();
		// The Next card offers a course in its place (APP-1247).
		expect(
			screen.getByRole("button", { name: /Choose a course/ }),
		).toBeEnabled();
		expect(mockPush).not.toHaveBeenCalled();
		expect(mockToastError).not.toHaveBeenCalled();
	});

	it("still opens a simulation while the real round is being stopped", async () => {
		mockActive = round(true);
		const stop = await homeWhileStopping("real-round");
		expect(startNew()).not.toBeBusy();
		expect(card()).toBeEnabled();
		await fireEvent.press(card());
		expect(mockPush.mock.calls).toEqual([["/play"]]);
		await stop.succeed();
	});
});

describe("Home without a round in progress (APP-1247)", () => {
	const course = (id: string, name: string) => ({
		_id: id,
		name,
		location: { lat: 52, lng: 5 },
	});
	beforeEach(() => {
		mockActive = null;
		writePreference(PREFERENCE_KEYS.firstRunSeen, "1");
	});

	it("offers the home course, without asking for location", async () => {
		mockQueries.courses = [
			course("a", "Amelisweerd"),
			course("b", "Bernardus"),
		];
		mockQueries.settings = { handicapIndex: 11.5, homeCourseId: "b" };
		await render(inApp());
		const next = screen.getByRole("button", { name: /Start at Bernardus/ });
		expect(screen.getByText("Home course")).toBeTruthy();
		await fireEvent.press(next);
		expect(mockPush.mock.calls).toEqual([["/setup/b"]]);
	});

	it("lets the golfer pick another course than the offered one", async () => {
		mockQueries.courses = [course("b", "Bernardus")];
		mockQueries.settings = { handicapIndex: 11.5, homeCourseId: "b" };
		await render(inApp());
		await fireEvent.press(
			screen.getByRole("button", { name: "Choose another course" }),
		);
		expect(mockPush.mock.calls).toEqual([["/courses"]]);
	});

	it("asks for a course when there is no home course", async () => {
		mockQueries.courses = [course("a", "Amelisweerd")];
		await render(inApp());
		await fireEvent.press(
			screen.getByRole("button", { name: /Choose a course/ }),
		);
		expect(mockPush.mock.calls).toEqual([["/courses"]]);
	});

	it("lists the setup steps that were skipped, until they are done", async () => {
		mockQueries.settings = { handicapIndex: null, homeCourseId: null };
		mockQueries.clubs = [];
		await render(inApp());
		expect(screen.getByText("FINISH SETTING UP")).toBeTruthy();
		for (const step of [
			"Add your handicap",
			"Choose your home course",
			"Fill your bag",
		]) {
			expect(screen.getByText(step)).toBeTruthy();
		}
		await fireEvent.press(screen.getByText("Fill your bag"));
		expect(mockPush.mock.calls).toEqual([["/profile/clubs"]]);
	});

	it("hides the list once every step is done", async () => {
		mockQueries.courses = [course("b", "Bernardus")];
		mockQueries.settings = { handicapIndex: 11.5, homeCourseId: "b" };
		await render(inApp());
		expect(screen.queryByText("FINISH SETTING UP")).toBeNull();
	});
});
