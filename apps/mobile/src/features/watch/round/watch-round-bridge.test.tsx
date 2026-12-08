/**
 * The bridge's hook wiring for a finished round (APP-1324, guarding APP-1200):
 * `contextFor` is tested on its own; this proves the bridge hands it the
 * revision of the round's last read, not the one taken when `active` turns
 * null.
 */
import { act, render } from "@testing-library/react-native";
import { Platform } from "react-native";
import { useActiveRound } from "../../rounds/use-active-round";
import { WatchRoundBridge } from "./watch-round-bridge";
import { WATCH_CONTEXT_VERSION } from "./watch-round-context";
import { noteRoundFinished } from "./watch-round-store";

type Listener = (event: {
	id: string;
	message: Record<string, unknown>;
}) => Promise<void>;

const mockUpdate = jest.fn(async (_context: unknown) => "sent");
const mockReply = jest.fn();
const mockListeners: Listener[] = [];
const mockSaveHole = jest.fn(async (_args: unknown) => null);
let mockRev = 100;
const mockNextRev = jest.fn(() => ++mockRev);

jest.mock("../../../../modules/watch-connectivity", () => ({
	updateWatchContext: (context: unknown) => mockUpdate(context),
	watchSupported: () => true,
	addWatchMessageListener: (listener: Listener) => {
		mockListeners.push(listener);
		return { remove: () => mockListeners.splice(0) };
	},
	replyToWatch: (...args: unknown[]) => mockReply(...args),
}));
jest.mock("./watch-context-rev", () => ({ nextWatchRev: () => mockNextRev() }));
jest.mock("convex/react", () => ({
	useMutation: () => mockSaveHole,
	useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
}));
jest.mock("../../rounds/use-active-round", () => ({
	useActiveRound: jest.fn(),
}));
jest.mock("../../profile/use-units", () => ({ useUnits: () => "meters" }));
jest.mock("../../rounds/formats/use-game", () => ({
	useGame: () => () => ({ cardStanding: () => null }),
}));
jest.mock("../../simulation/mode/use-simulation-mode", () => ({
	useSimulationMode: () => ({ simulating: false, setSimulating: jest.fn() }),
}));
jest.mock("../../../monitoring/report", () => ({
	reportWatchEntryRejected: jest.fn(),
}));

const round = {
	round: {
		_id: "r1",
		format: "stroke",
		currentHoleIndex: 0,
		players: [{ playingHandicap: 0 }],
		holeRefs: ["1", "2", "3"],
	},
	course: { name: "De Haar" },
	holes: [1, 2, 3].map((n) => ({ ref: String(n), par: 4, strokeIndex: n })),
	scores: [],
} as unknown as ReturnType<typeof useActiveRound>;

const os = Platform.OS;

beforeEach(() => {
	Platform.OS = "ios";
});

afterAll(() => {
	Platform.OS = os;
});

const lastContext = () => mockUpdate.mock.calls.at(-1)?.[0];

describe("WatchRoundBridge", () => {
	it("sends a finished round with the revision of the read before the save", async () => {
		// Read: round r1 as Convex has it, revision N.
		jest.mocked(useActiveRound).mockReturnValue(round);
		await render(<WatchRoundBridge />);
		const playing = lastContext() as { state: string; rev: number };
		expect(playing).toMatchObject({ state: "playing", round: { id: "r1" } });
		const readRev = playing.rev;

		// Save: a score from the watch resolves and is answered at revision M.
		const [listener] = mockListeners;
		await act(async () => {
			await listener?.({
				id: "m1",
				message: {
					id: "e1",
					kind: "score",
					roundId: "r1",
					holeIndex: 0,
					strokes: 5,
				},
			});
		});
		expect(mockSaveHole).toHaveBeenCalledTimes(1);
		expect(mockReply).toHaveBeenCalledWith("m1", "saved", expect.any(Number));
		const saveRev = mockReply.mock.calls[0]?.[2] as number;
		expect(saveRev).toBeGreaterThan(readRev);

		// Finish: the round ends on this phone and the active round turns null.
		const revsBefore = mockNextRev.mock.calls.length;
		jest.mocked(useActiveRound).mockReturnValue(null);
		await act(async () => {
			noteRoundFinished("r1");
		});
		// The bridge did take a fresh revision for the new `active`...
		expect(mockNextRev.mock.calls.length).toBeGreaterThan(revsBefore);
		// ...but the finished round keeps its read's, below the save's.
		expect(lastContext()).toEqual({
			v: WATCH_CONTEXT_VERSION,
			state: "finished",
			round: expect.objectContaining({ id: "r1" }),
			rev: readRev,
		});
	});
});
