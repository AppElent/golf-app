import { act, renderHook } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { useFinishRound } from "./use-finish-round";

const mockPush = jest.fn();
const mockDismiss = jest.fn();
const mockEnd = jest.fn();
const mockFinish = jest.fn();
jest.mock("expo-router", () => ({
	useRouter: () => ({ push: mockPush, dismissAll: mockDismiss }),
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => async () => true,
}));
jest.mock("../../simulation/mode/use-end-simulation", () => ({
	useEndSimulation: () => mockEnd,
}));
jest.mock("../../watch/round/watch-round-store", () => ({
	noteRoundFinished: jest.fn(),
}));
jest.mock("../outbox/use-round-writes", () => ({
	useRoundWrites: () => ({ finish: mockFinish }),
}));
jest.mock("../../../feedback/haptics", () => ({
	haptics: { saveConfirmed: jest.fn() },
}));

it.each([
	{ simulated: false, queued: false },
	{ simulated: true, queued: false },
	{ simulated: false, queued: true },
])(
	"opens Round complete only after a real synced finish %o",
	async ({ simulated, queued }) => {
		jest.clearAllMocks();
		mockFinish.mockResolvedValueOnce({ queued });
		const { result } = await renderHook(useFinishRound, {
			wrapper: LocaleProvider,
		});
		await act(async () => {
			await result.current.finishRound(
				{
					round: {
						_id: "round",
						simulated,
						format: "stroke",
						players: [{ name: "Eric" }],
					},
					holes: [{ ref: "1", par: 4 }],
				} as Parameters<typeof result.current.finishRound>[0],
				[{ holeIndex: 0, playerIndex: 0, strokes: 4 }],
			);
		});
		expect(mockDismiss).toHaveBeenCalledTimes(1);
		expect(mockEnd).toHaveBeenCalledTimes(simulated ? 1 : 0);
		expect(mockPush.mock.calls.map(([route]) => route.pathname)).toEqual(
			simulated || queued
				? []
				: ["/rounds/[roundId]", "/round-complete/[roundId]"],
		);
	},
);
