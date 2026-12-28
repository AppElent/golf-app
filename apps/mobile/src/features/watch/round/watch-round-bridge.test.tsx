/**
 * The bridge's wiring, which the tests of its parts do not cover:
 * - a finished round goes out with the revision of its last read, not the one
 *   taken when `active` turns null (APP-1324, guarding APP-1200);
 * - a watch message reaches its mutation and is answered, also when the
 *   native module gave up on the answer first (APP-1201);
 * - without signal, a watch entry goes into the phone's outbox and is
 *   answered "saved" (APP-1244), also while Convex is signed out by a token
 *   it could not refresh;
 * - a watch score carries the row it was entered over, so a replay over a
 *   newer value is a conflict, and a phone Finish queues the watch's entries
 *   it answered "retry" first (APP-2160).
 */
import { act, render } from "@testing-library/react-native";
import { Platform } from "react-native";
import { beforeFinish } from "../../rounds/outbox/before-finish";
import {
	type OutboxApi,
	OutboxContext,
} from "../../rounds/outbox/outbox-context";
import { useActiveRound } from "../../rounds/use-active-round";
import { resetWatchRunnerState, WatchRoundBridge } from "./watch-round-bridge";
import { WATCH_CONTEXT_VERSION } from "./watch-round-context";
import { noteRoundFinished } from "./watch-round-store";

type Listener = (event: {
	id: string;
	message: Record<string, unknown>;
}) => Promise<void>;

const mockUpdate = jest.fn(async (_context: unknown) => "sent");
const mockReply = jest.fn();
const mockListeners: Listener[] = [];
const mockSaveHole = jest.fn(async (_args: unknown): Promise<unknown> => null);
const mockSetCurrentHole = jest.fn(async (_args: unknown) => null);
let mockRev = 100;
let mockConvexAuth = { isAuthenticated: true, isLoading: false };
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
	useMutation: (mutation: never) => {
		const { getFunctionName } =
			jest.requireActual<typeof import("convex/server")>("convex/server");
		const name = getFunctionName(mutation);
		if (name === "rounds:saveHole") return mockSaveHole;
		if (name === "rounds:setCurrentHole") return mockSetCurrentHole;
		// The other round writes `useRoundWrites` holds; the watch sends none.
		if (
			name === "shots:mark" ||
			name === "shots:markQueued" ||
			name === "rounds:finish"
		)
			return jest.fn();
		throw new Error(`Unexpected mutation ${name}`);
	},
	useConvexAuth: () => mockConvexAuth,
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

const score = {
	id: "e1",
	kind: "score",
	roundId: "r1",
	holeIndex: 0,
	strokes: 5,
};

beforeEach(() => {
	mockConvexAuth = { isAuthenticated: true, isLoading: false };
	Platform.OS = "ios";
	jest.clearAllMocks();
	resetWatchRunnerState();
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
				message: score,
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

	it("saves a score from the watch and answers it", async () => {
		jest.mocked(useActiveRound).mockReturnValue(round);
		await render(<WatchRoundBridge />);
		await act(async () => {
			await mockListeners[0]?.({ id: "m1", message: score });
		});
		expect(mockSaveHole).toHaveBeenCalledTimes(1);
		expect(mockSaveHole).toHaveBeenCalledWith({
			roundId: "r1",
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 5, nr: false }],
		});
		expect(mockSetCurrentHole).not.toHaveBeenCalled();
		expect(mockReply.mock.calls).toEqual([["m1", "saved", mockRev]]);
	});

	it("moves to the hole the watch shows and answers it", async () => {
		jest.mocked(useActiveRound).mockReturnValue(round);
		await render(<WatchRoundBridge />);
		await act(async () => {
			await mockListeners[0]?.({
				id: "m1",
				message: { id: "e2", kind: "hole", roundId: "r1", holeIndex: 2 },
			});
		});
		expect(mockSetCurrentHole.mock.calls).toEqual([
			[{ roundId: "r1", holeIndex: 2 }],
		]);
		expect(mockSaveHole).not.toHaveBeenCalled();
		expect(mockReply.mock.calls).toEqual([["m1", "saved", mockRev]]);
	});

	it("answers a save that outlives the module's 20 s wait on the resend, saved once", async () => {
		let settle: (value: null) => void = () => {};
		mockSaveHole.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					settle = resolve;
				}),
		);
		jest.mocked(useActiveRound).mockReturnValue(round);
		await render(<WatchRoundBridge />);
		const [listener] = mockListeners;

		// The module answers m1 "retry" by itself after 20 s
		// (`WatchLink.replyTimeout`), so the watch sends the entry again as m2
		// while the first save still runs.
		const first = listener?.({ id: "m1", message: score });
		await act(async () => {
			await listener?.({ id: "m2", message: score });
		});
		expect(mockReply.mock.calls).toEqual([["m2", "retry", undefined]]);

		// The save resolves late: the module drops this answer to m1.
		await act(async () => {
			settle(null);
			await first;
		});
		const rev = mockRev;
		expect(mockReply).toHaveBeenLastCalledWith("m1", "saved", rev);

		// The next resend learns that it was saved, and when.
		await act(async () => {
			await listener?.({ id: "m3", message: score });
		});
		expect(mockReply).toHaveBeenLastCalledWith("m3", "saved", rev);
		expect(mockSaveHole).toHaveBeenCalledTimes(1);
	});

	it("puts a watch score in the outbox without signal and answers saved", async () => {
		const admit = jest.fn(() => ({ live: false, id: "q1" }));
		const outbox = {
			account: "u1",
			entries: [],
			connected: false,
			queueing: true,
			sending: false,
			synced: false,
			justSettled: null,
			admit,
			release: jest.fn(),
			pickClub: jest.fn((): "pending" | string | null => "pending"),
			tellConflicts: jest.fn(),
			settle: jest.fn(() => true),
		} satisfies OutboxApi;
		jest.mocked(useActiveRound).mockReturnValue(round);
		await render(
			<OutboxContext.Provider value={outbox}>
				<WatchRoundBridge />
			</OutboxContext.Provider>,
		);
		await act(async () => {
			await mockListeners[0]?.({ id: "m1", message: score });
		});
		expect(mockSaveHole).not.toHaveBeenCalled();
		// Named by the Watch entry's id, so a resend after a restart stores once.
		expect(admit).toHaveBeenCalledWith({
			id: "watch-e1",
			kind: "saveHole",
			roundId: "r1",
			args: expect.objectContaining({
				holeIndex: 0,
				scores: [expect.objectContaining({ playerIndex: 0, strokes: 5 })],
			}),
		});
		expect(mockReply).toHaveBeenCalledWith("m1", "saved", expect.any(Number));
	});

	it("queues a watch score on the round last read while Convex is signed out", async () => {
		const admit = jest.fn(() => ({ live: false, id: "q1" }));
		const outbox = {
			account: "u1",
			entries: [],
			connected: true,
			queueing: true,
			sending: false,
			synced: false,
			justSettled: null,
			admit,
			release: jest.fn(),
			pickClub: jest.fn((): "pending" | string | null => "pending"),
			tellConflicts: jest.fn(),
			settle: jest.fn(() => true),
		} satisfies OutboxApi;
		const tree = () => (
			<OutboxContext.Provider value={outbox}>
				<WatchRoundBridge />
			</OutboxContext.Provider>
		);
		jest.mocked(useActiveRound).mockReturnValue(round);
		const view = await render(tree());
		// The token could not be refreshed: the server sees no user.
		mockConvexAuth = { isAuthenticated: false, isLoading: false };
		jest.mocked(useActiveRound).mockReturnValue(null);
		await view.rerender(tree());
		await act(async () => {
			await mockListeners[0]?.({ id: "m1", message: score });
		});
		expect(admit).toHaveBeenCalledWith(
			expect.objectContaining({ id: "watch-e1", roundId: "r1" }),
		);
		expect(mockReply).toHaveBeenCalledWith("m1", "saved", expect.any(Number));
	});

	it("refuses a watch score behind a finish queued while Convex is signed out", async () => {
		const admit = jest.fn(() => ({ live: false, id: "q1" }));
		const outbox = {
			account: "u1",
			entries: [] as OutboxApi["entries"],
			connected: false,
			queueing: true,
			sending: false,
			synced: false,
			justSettled: null,
			admit,
			release: jest.fn(),
			pickClub: jest.fn((): "pending" | string | null => "pending"),
			tellConflicts: jest.fn(),
			settle: jest.fn(() => true),
		} satisfies OutboxApi;
		const tree = () => (
			<OutboxContext.Provider value={{ ...outbox }}>
				<WatchRoundBridge />
			</OutboxContext.Provider>
		);
		jest.mocked(useActiveRound).mockReturnValue(round);
		const view = await render(tree());
		mockConvexAuth = { isAuthenticated: false, isLoading: false };
		jest.mocked(useActiveRound).mockReturnValue(null);
		// The golfer finished on the phone: the finish waits in the outbox.
		outbox.entries = [
			{ id: "f1", at: 1, roundId: "r1" as never, kind: "finish", args: {} },
		];
		await view.rerender(tree());
		await act(async () => {
			await mockListeners[0]?.({ id: "m1", message: score });
		});
		expect(admit).not.toHaveBeenCalled();
		expect(mockReply).toHaveBeenCalledWith("m1", "rejected", undefined);
	});

	describe("ordering against other devices and a Finish (APP-2160)", () => {
		const queuedOutbox = () => {
			const admit = jest.fn((_entry: unknown, _options?: { queue?: true }) => ({
				live: false,
				id: "q1",
			}));
			const outbox = {
				account: "u1",
				entries: [],
				connected: false,
				queueing: true,
				sending: false,
				synced: false,
				justSettled: null,
				admit,
				release: jest.fn(),
				pickClub: jest.fn((): "pending" | string | null => "pending"),
				tellConflicts: jest.fn(),
				settle: jest.fn(() => true),
			} satisfies OutboxApi;
			return { admit, outbox };
		};
		const withRow = (row: Record<string, unknown>) =>
			({
				...round,
				scores: [{ holeIndex: 0, playerIndex: 0, strokes: 4, ...row }],
			}) as unknown as ReturnType<typeof useActiveRound>;
		const sent = (admit: jest.Mock) => {
			const [entry] = admit.mock.calls[0] ?? [];
			return (entry as { args: { scores: unknown[] } } | undefined)?.args
				.scores[0];
		};

		it("sends a replayed watch score with the row it was entered over, so a newer value wins", async () => {
			const { admit, outbox } = queuedOutbox();
			// The phone stored 4 since: revision 3, by another write.
			jest
				.mocked(useActiveRound)
				.mockReturnValue(withRow({ revision: 3, operationId: "phone:p9" }));
			await render(
				<OutboxContext.Provider value={outbox}>
					<WatchRoundBridge />
				</OutboxContext.Provider>,
			);
			await act(async () => {
				await mockListeners[0]?.({
					id: "m1",
					message: { ...score, baseRevision: 2, baseOp: "phone:p1" },
				});
			});
			// The revision the watch showed: the server finds 3 and keeps it,
			// and the outbox tells the conflict.
			expect(sent(admit)).toMatchObject({
				playerIndex: 0,
				strokes: 5,
				revision: 2,
				readOperationId: "phone:p1",
			});
			expect(mockReply).toHaveBeenCalledWith("m1", "saved", expect.any(Number));
		});

		it("never makes the watch conflict with its own earlier save", async () => {
			const { admit, outbox } = queuedOutbox();
			jest
				.mocked(useActiveRound)
				.mockReturnValue(
					withRow({ revision: 3, operationId: "phone:watch-e0" }),
				);
			await render(
				<OutboxContext.Provider value={outbox}>
					<WatchRoundBridge />
				</OutboxContext.Provider>,
			);
			await act(async () => {
				await mockListeners[0]?.({
					id: "m1",
					message: { ...score, baseRevision: 2, replaces: ["e0"] },
				});
			});
			expect(sent(admit)).toMatchObject({
				revision: 3,
				readOperationId: "phone:watch-e0",
			});
		});

		it("saves a score from an older watch build as before, last write wins", async () => {
			const { admit, outbox } = queuedOutbox();
			jest
				.mocked(useActiveRound)
				.mockReturnValue(withRow({ revision: 3, operationId: "phone:p9" }));
			await render(
				<OutboxContext.Provider value={outbox}>
					<WatchRoundBridge />
				</OutboxContext.Provider>,
			);
			await act(async () => {
				await mockListeners[0]?.({ id: "m1", message: score });
			});
			expect(sent(admit)).not.toHaveProperty("revision");
			expect(sent(admit)).not.toHaveProperty("readOperationId");
		});

		it("queues a watch score it answered retry ahead of a phone Finish", async () => {
			const { admit, outbox } = queuedOutbox();
			const tree = () => (
				<OutboxContext.Provider value={outbox}>
					<WatchRoundBridge />
				</OutboxContext.Provider>
			);
			// The round is still loading when the watch's score arrives.
			jest.mocked(useActiveRound).mockReturnValue(undefined);
			const view = await render(tree());
			await act(async () => {
				await mockListeners[0]?.({ id: "m1", message: score });
			});
			expect(mockReply).toHaveBeenLastCalledWith("m1", "retry", undefined);
			expect(admit).not.toHaveBeenCalled();
			// Loaded; the golfer taps Finish before the watch resends.
			jest.mocked(useActiveRound).mockReturnValue(round);
			await view.rerender(tree());
			await act(async () => {
				await beforeFinish("r1");
			});
			// In the outbox ahead of the Finish, never sent live.
			expect(admit).toHaveBeenCalledWith(
				expect.objectContaining({ id: "watch-e1", kind: "saveHole" }),
				{ queue: true },
			);
			// The watch's resend learns it is saved, and it is stored once.
			await act(async () => {
				await mockListeners[0]?.({ id: "m2", message: score });
			});
			expect(mockReply).toHaveBeenLastCalledWith(
				"m2",
				"saved",
				expect.any(Number),
			);
			expect(admit).toHaveBeenCalledTimes(1);
		});

		it("still queues it ahead of a Finish after the bridge remounted (sign-in round trip)", async () => {
			const { admit, outbox } = queuedOutbox();
			const tree = () => (
				<OutboxContext.Provider value={outbox}>
					<WatchRoundBridge />
				</OutboxContext.Provider>
			);
			jest.mocked(useActiveRound).mockReturnValue(undefined);
			const first = await render(tree());
			await act(async () => {
				await mockListeners.at(-1)?.({ id: "m1", message: score });
			});
			expect(mockReply).toHaveBeenLastCalledWith("m1", "retry", undefined);
			await first.unmount();
			jest.mocked(useActiveRound).mockReturnValue(round);
			await render(tree());
			await act(async () => {
				await beforeFinish("r1");
			});
			expect(admit).toHaveBeenCalledWith(
				expect.objectContaining({ id: "watch-e1", kind: "saveHole" }),
				{ queue: true },
			);
		});

		it("leaves another round's waiting entries alone at a Finish", async () => {
			const { admit, outbox } = queuedOutbox();
			jest.mocked(useActiveRound).mockReturnValue(undefined);
			const view = await render(
				<OutboxContext.Provider value={outbox}>
					<WatchRoundBridge />
				</OutboxContext.Provider>,
			);
			await act(async () => {
				await mockListeners[0]?.({ id: "m1", message: score });
			});
			jest.mocked(useActiveRound).mockReturnValue(round);
			await view.rerender(
				<OutboxContext.Provider value={outbox}>
					<WatchRoundBridge />
				</OutboxContext.Provider>,
			);
			await act(async () => {
				await beforeFinish("r2");
			});
			expect(admit).not.toHaveBeenCalled();
		});
	});
});
