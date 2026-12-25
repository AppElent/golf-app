import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { lightColors } from "../../../theme/tokens";
import type { ActiveRound } from "../use-active-round";
import { ScorecardScreen } from "./scorecard-screen";

const mockAbandon = jest.fn(
	(_args: unknown): Promise<void> => Promise.resolve(),
);
const mockConfirm = jest.fn(async (_options: unknown) => true);
const mockEndSimulation = jest.fn();
const mockFinishRound = jest.fn(async () => true);
let mockCanFinish = true;
let mockActive: ActiveRound | null;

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
jest.mock("../use-active-round", () => ({ useActiveRound: () => mockActive }));
jest.mock("./use-finish-round", () => ({
	useFinishRound: () => ({
		pending: false,
		error: null,
		label: () => "Finish round",
		canFinish: () => mockCanFinish,
		finishRound: mockFinishRound,
	}),
}));
jest.mock("../../simulation/mode/use-end-simulation", () => ({
	useEndSimulation: () => mockEndSimulation,
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
// The native header has no buttons to press in Jest.
jest.mock("../../../ui/nav-header", () => {
	const { Button } =
		jest.requireActual<typeof import("react-native")>("react-native");
	return {
		NavHeader: ({
			left,
		}: {
			left: { label: string; onPress: () => void; disabled?: boolean };
		}) => (
			<Button
				title={left.label}
				onPress={left.onPress}
				disabled={left.disabled}
			/>
		),
	};
});

const round = (simulated: boolean) =>
	({
		round: {
			_id: "round",
			format: "stroke",
			simulated,
			currentHoleIndex: 1,
			startHoleIndex: 0,
			players: [{ name: "Eric" }],
		},
		course: { name: "De Oosterhoutse" },
		holes: [1, 2, 3].map((n) => ({ ref: String(n), par: 4, strokeIndex: n })),
		scores: [{ holeIndex: 0, playerIndex: 0, strokes: 5 }],
	}) as unknown as ActiveRound;

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const abandonButton = () => button("Discard round");
/** The score of hole 1, a way back to entering scores. */
const score = () => button(/^Edit hole 1, /);

/** Home, Play and the scorecard on a real router, so a held screen is held. */
async function openScorecard(simulated = false) {
	mockActive = round(simulated);
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<Stack />
					</LocaleProvider>
				</AppearanceProvider>
			),
			index: () => <Text>Home</Text>,
			play: () => <Text>Play</Text>,
			scorecard: ScorecardScreen,
			score: () => <Text>Score sheet</Text>,
			"handicap-table": () => <Text>Handicap table</Text>,
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/play"));
	await act(async () => router.push("/scorecard"));
	expect(screen).toHavePathname("/scorecard");
}

/** Confirms the abandon and leaves it running. */
async function startAbandon() {
	let settle = { succeed: () => {}, fail: () => {} };
	mockAbandon.mockReturnValueOnce(
		new Promise((resolve, reject) => {
			settle = { succeed: resolve, fail: () => reject(new Error("offline")) };
		}),
	);
	await fireEvent.press(abandonButton());
	expect(abandonButton()).toBeBusy();
	return settle;
}

beforeEach(() => {
	jest.clearAllMocks();
	mockConfirm.mockResolvedValue(true);
	mockCanFinish = true;
});

describe("ScorecardScreen opened by the open-round reminder (APP-2062)", () => {
	async function openFromReminder(roundId = "round") {
		await renderRouter(
			{
				_layout: () => (
					<AppearanceProvider>
						<LocaleProvider>
							<Stack />
						</LocaleProvider>
					</AppearanceProvider>
				),
				index: () => <Text>Home</Text>,
				scorecard: ScorecardScreen,
			},
			{ initialUrl: `/scorecard?finish=${roundId}` },
		);
	}

	it("opens the finish dialog for that round once", async () => {
		mockActive = round(false);
		await openFromReminder();
		expect(mockFinishRound).toHaveBeenCalledTimes(1);
		expect(mockFinishRound).toHaveBeenCalledWith(
			mockActive,
			mockActive?.scores,
		);
		expect(screen).toHavePathname("/scorecard");
	});

	it.each([
		["another round is open", () => round(false), "round_old"],
		["a practice round is open", () => round(true), "round"],
		["no hole can be finished", () => round(false), "round"],
	])("shows the scorecard alone when %s", async (what, make, roundId) => {
		mockActive = make();
		mockCanFinish = what !== "no hole can be finished";
		await openFromReminder(roundId);
		expect(mockFinishRound).not.toHaveBeenCalled();
	});

	it("never opens it without the reminder", async () => {
		await openScorecard();
		expect(mockFinishRound).not.toHaveBeenCalled();
	});
});

describe("ScorecardScreen while the round is being abandoned (APP-1489)", () => {
	it("names the scored holes it deletes, with Resume as the way out (APP-2061)", async () => {
		mockConfirm.mockResolvedValue(false);
		await openScorecard();
		await fireEvent.press(abandonButton());
		expect(mockConfirm).toHaveBeenCalledWith(
			expect.objectContaining({
				title: "Discard this round?",
				message: "Deletes 1 scored hole.",
				confirmLabel: "Discard round",
				cancelLabel: "Resume",
				destructive: true,
			}),
		);
	});

	it("leads nowhere until the abandon settles", async () => {
		await openScorecard();
		const { succeed } = await startAbandon();
		expect(mockEndCard).toHaveBeenCalledWith("immediate");

		expect(button("Done")).toBeDisabled();
		await fireEvent.press(button("Done"));
		expect(screen.queryByRole("button", { name: /^Edit hole/ })).toBeNull();
		// What a swipe down and Android's back button ask of the router.
		await act(async () => router.back());
		expect(screen).toHavePathname("/scorecard");

		await act(async () => succeed());
	});

	it.each([false, true])(
		"closes the scorecard and Play once it succeeds (simulated: %s)",
		async (simulated) => {
			await openScorecard(simulated);
			const { succeed } = await startAbandon();
			await act(async () => succeed());
			expect(screen).toHavePathname("/");
			expect(router.canGoBack()).toBe(false);
			expect(mockEndSimulation).toHaveBeenCalledTimes(simulated ? 1 : 0);
		},
	);

	it("closes when the round is gone before the abandon answers", async () => {
		await openScorecard();
		const { succeed } = await startAbandon();
		mockActive = null;
		await act(async () => succeed());
		expect(screen).toHavePathname("/");
	});

	it("closes the handicap table with it when that is open on top", async () => {
		await openScorecard();
		const { succeed } = await startAbandon();
		await act(async () => router.push("/handicap-table"));
		expect(screen).toHavePathname("/handicap-table");
		await act(async () => succeed());
		expect(screen).toHavePathname("/");
		expect(router.canGoBack()).toBe(false);
	});

	it("shows the error and opens up again when it fails", async () => {
		await openScorecard();
		const { fail } = await startAbandon();
		await act(async () => fail());
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Could not discard the round. Check your connection.",
		);
		await fireEvent.press(score());
		expect(screen).toHavePathname("/score");
		await act(async () => router.back());
		await fireEvent.press(button("Done"));
		expect(screen).toHavePathname("/play");
	});

	it("changes nothing when the confirmation is cancelled", async () => {
		await openScorecard();
		mockConfirm.mockResolvedValue(false);
		await fireEvent.press(abandonButton());
		expect(mockAbandon).not.toHaveBeenCalled();
		expect(mockEndCard).not.toHaveBeenCalled();
		await fireEvent.press(score());
		expect(screen).toHavePathname("/score");
		await act(async () => router.back());
		await fireEvent.press(button("Done"));
		expect(screen).toHavePathname("/play");
	});
});

it("keeps its own header colour when content sits under it (APP-1530)", async () => {
	await openScorecard();
	// What iOS gets: it draws the light band only in a header without a colour.
	const [header] = screen.container.queryAll(
		(node) =>
			node.type === "RNSScreenStackHeaderConfig" &&
			node.props.title === "scorecard",
	);
	expect(header.props).toMatchObject({
		backgroundColor: lightColors.bg,
		translucent: false,
		hideShadow: true,
	});
});
