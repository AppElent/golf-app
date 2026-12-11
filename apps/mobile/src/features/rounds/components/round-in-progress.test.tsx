import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import type { ActiveRound } from "../use-active-round";
import { RoundInProgress } from "./round-in-progress";

const mockAbandon = jest.fn(
	(_args: unknown): Promise<void> => Promise.resolve(),
);
const mockConfirm = jest.fn(async (_options: unknown) => true);
const mockRouter = { dismissAll: jest.fn(), push: jest.fn() };
const mockSetSimulating = jest.fn();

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
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
jest.mock("../../simulation/mode/use-simulation-mode", () => ({
	useSimulationMode: () => ({ setSimulating: mockSetSimulating }),
}));

const active = {
	round: { _id: "round" },
	course: { name: "De Oosterhoutse" },
	holes: [1, 2, 3].map((n) => ({ ref: String(n), par: 4, strokeIndex: n })),
	scores: [{ holeIndex: 0, playerIndex: 0, strokes: 5 }],
} as unknown as ActiveRound;

const stopButton = () => screen.getByRole("button", { name: "Stop round" });

beforeEach(async () => {
	jest.clearAllMocks();
	mockConfirm.mockResolvedValue(true);
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<RoundInProgress active={active} />
			</LocaleProvider>
		</AppearanceProvider>,
	);
});

describe("RoundInProgress (APP-1448)", () => {
	it("stops the round after a destructive confirmation, and stays put", async () => {
		await fireEvent.press(stopButton());
		expect(mockConfirm).toHaveBeenCalledWith(
			expect.objectContaining({
				message:
					"De Oosterhoutse, 1 of 3 played. Resume it, or stop it to start a new round. Stopping deletes its scores.",
				confirmLabel: "Stop round",
				destructive: true,
			}),
		);
		expect(mockAbandon).toHaveBeenCalledWith({ roundId: "round" });
		expect(mockRouter.dismissAll).not.toHaveBeenCalled();
		expect(mockRouter.push).not.toHaveBeenCalled();
		// A running simulation is another round: leave it alone.
		expect(mockSetSimulating).not.toHaveBeenCalled();
	});

	it("changes nothing when cancelled", async () => {
		mockConfirm.mockResolvedValue(false);
		await fireEvent.press(stopButton());
		expect(mockAbandon).not.toHaveBeenCalled();
		expect(mockEndCard).not.toHaveBeenCalled();
		expect(stopButton()).toBeEnabled();
	});

	it("is busy while stopping, and ignores a second tap", async () => {
		let finish = () => {};
		mockAbandon.mockReturnValueOnce(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		await fireEvent.press(stopButton());
		expect(stopButton()).toBeBusy();
		await fireEvent.press(stopButton());
		expect(mockConfirm).toHaveBeenCalledTimes(1);
		expect(mockAbandon).toHaveBeenCalledTimes(1);
		await act(async () => finish());
	});

	it("does not resume a round that is being stopped", async () => {
		let finish = () => {};
		mockAbandon.mockReturnValueOnce(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		await fireEvent.press(stopButton());
		expect(mockEndCard).toHaveBeenCalledWith("immediate");
		await fireEvent.press(screen.getByRole("button", { name: "Resume round" }));
		expect(mockRouter.push).not.toHaveBeenCalled();
		await act(async () => finish());
	});

	it("shows the error when stopping fails, and can be retried", async () => {
		mockAbandon.mockImplementationOnce(async () => {
			throw new Error(
				"[CONVEX M(rounds:abandon)] [Request ID: 1] Server Error",
			);
		});
		await fireEvent.press(stopButton());
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Could not stop the round.",
		);
		await fireEvent.press(stopButton());
		expect(mockAbandon).toHaveBeenCalledTimes(2);
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("still resumes the round", async () => {
		await fireEvent.press(screen.getByRole("button", { name: "Resume round" }));
		expect(mockSetSimulating).toHaveBeenCalledWith(false);
		expect(mockRouter.push).toHaveBeenCalledWith("/play");
		expect(mockAbandon).not.toHaveBeenCalled();
	});
});
