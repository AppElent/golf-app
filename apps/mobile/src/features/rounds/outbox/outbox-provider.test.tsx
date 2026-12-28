/**
 * The outbox provider (APP-1244): a club picked for a mark still waiting
 * follows it to its shot, and writes wait while Convex is signed out; a
 * waiting finish that lands is remembered for round detail (APP-2163).
 */
import { act, renderHook } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import { type ReactNode, useContext } from "react";
import { LocaleProvider } from "../../../i18n";
import { reportError } from "../../../monitoring/report";
import { OutboxContext } from "./outbox-context";
import type { OutboxEntry } from "./outbox-model";
import { OutboxProvider, SYNCED_MS } from "./outbox-provider";
import { appendEntry, readOutbox, resetOutboxMemory } from "./outbox-store";

const mockSetClub = jest.fn(async (_args: unknown) => null);
const mockFinish = jest.fn(async (_args: unknown) => ({}));
let mockSocket = { isWebSocketConnected: false };
let mockAuth = { isAuthenticated: true, isLoading: false };
// What the client reads now, when it differs from the last render's state.
let mockSocketNow: { isWebSocketConnected: boolean } | null = null;
jest.mock("convex/react", () => ({
	useConvex: () => ({ connectionState: () => mockSocketNow ?? mockSocket }),
	useConvexConnectionState: () => mockSocket,
	useConvexAuth: () => mockAuth,
	useMutation: (mutation: never) => {
		const { getFunctionName } =
			jest.requireActual<typeof import("convex/server")>("convex/server");
		const name = getFunctionName(mutation);
		return name === "shots:setClub"
			? mockSetClub
			: name === "rounds:finish"
				? mockFinish
				: jest.fn();
	},
}));
let mockUuid = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++mockUuid}` }));
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: () => undefined,
}));
jest.mock("../../../monitoring/report", () => ({
	reportError: jest.fn(),
	reportOutboxRejected: jest.fn(),
}));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn(), success: jest.fn() }),
}));

const mark: OutboxEntry = {
	id: "m1",
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
	kind: "mark",
	args: { holeIndex: 0, position: { lat: 52, lng: 4 }, markedAt: 1 },
};

const wrapper = ({ children }: { children: ReactNode }) => (
	<LocaleProvider>
		<OutboxProvider account="u1">{children}</OutboxProvider>
	</LocaleProvider>
);

async function render() {
	const { result } = await renderHook(() => useContext(OutboxContext), {
		wrapper,
	});
	const outbox = () => {
		if (!result.current) throw new Error("no outbox");
		return result.current;
	};
	return outbox;
}

beforeEach(() => {
	mockSocket = { isWebSocketConnected: false };
	mockSocketNow = null;
	mockAuth = { isAuthenticated: true, isLoading: false };
	jest.clearAllMocks();
	(Storage as unknown as { __clear: () => void }).__clear();
	resetOutboxMemory();
});

it("keeps a club picked while the mark waits, as its own entry once the mark is stored", async () => {
	appendEntry("u1", mark);
	const outbox = await render();
	let picked: unknown;
	await act(async () => {
		picked = outbox().pickClub("m1", "7i");
	});
	expect(picked).toBe("pending");
	expect(readOutbox("u1")[0]).toMatchObject({ club: "7i" });
	await act(async () => {
		outbox().settle("m1", { shotId: "s1" });
	});
	// One write: the mark goes, its club stays on disk until Convex has it.
	resetOutboxMemory();
	const [club] = readOutbox("u1");
	expect(readOutbox("u1")).toHaveLength(1);
	expect(club).toMatchObject({
		kind: "club",
		roundId: "r1",
		args: { shotId: "s1", club: "7i" },
	});
	expect(club?.id.startsWith("m1-club-")).toBe(true);
});

it("says so and keeps the earlier club when the disk refuses a pick", async () => {
	appendEntry("u1", { ...mark, club: "7i" });
	const outbox = await render();
	const spy = jest.spyOn(Storage, "setItemSync").mockImplementationOnce(() => {
		throw new Error("disk full");
	});
	await act(async () => {
		outbox().pickClub("m1", "8i");
	});
	spy.mockRestore();
	expect(reportError).toHaveBeenCalled();
	expect(readOutbox("u1")[0]).toMatchObject({ club: "7i" });
	resetOutboxMemory();
	expect(readOutbox("u1")[0]).toMatchObject({ club: "7i" });
});

it("does not send a club live behind waiting writes when the disk refuses it", async () => {
	appendEntry("u1", mark);
	const outbox = await render();
	await act(async () => {
		outbox().settle("m1", { shotId: "s1" });
	});
	appendEntry("u1", { ...mark, id: "m2" });
	// Signal is back and Convex signed in (the replay has not started yet):
	// only the waiting m2 keeps the club off the wire.
	mockSocketNow = { isWebSocketConnected: true };
	const spy = jest.spyOn(Storage, "setItemSync").mockImplementationOnce(() => {
		throw new Error("disk full");
	});
	let picked: unknown;
	await act(async () => {
		picked = outbox().pickClub("m1", "7i");
	});
	spy.mockRestore();
	expect(picked).toBe("pending");
	expect(reportError).toHaveBeenCalled();
	expect(readOutbox("u1").map((e) => e.id)).toEqual(["m2"]);
});

it("leaves a newer pick when the answer to an earlier one arrives", async () => {
	appendEntry("u1", { ...mark, club: "7i" });
	const outbox = await render();
	await act(async () => {
		outbox().settle("m1", { shotId: "s1" });
	});
	const sent = readOutbox("u1")[0]?.id ?? "";
	// 7i is out; the golfer picks 8i before its answer.
	await act(async () => {
		outbox().pickClub("m1", "8i");
	});
	let settled: unknown;
	await act(async () => {
		settled = outbox().settle(sent, {});
	});
	expect(settled).toBe(false);
	expect(readOutbox("u1")).toEqual([
		expect.objectContaining({
			kind: "club",
			args: { shotId: "s1", club: "8i" },
		}),
	]);
});

it("keeps a club picked after the mark was stored on disk too", async () => {
	appendEntry("u1", mark);
	const outbox = await render();
	await act(async () => {
		outbox().settle("m1", { shotId: "s1" });
	});
	expect(readOutbox("u1")).toEqual([]);
	let picked: unknown;
	await act(async () => {
		picked = outbox().pickClub("m1", "7i");
	});
	expect(picked).toBe("pending");
	expect(readOutbox("u1")).toEqual([
		expect.objectContaining({
			kind: "club",
			roundId: "r1",
			args: { shotId: "s1", club: "7i" },
		}),
	]);
	expect(mockSetClub).not.toHaveBeenCalled();
});

it("sends a waiting club once the socket is back", async () => {
	appendEntry("u1", {
		id: "m1-club",
		at: 1,
		roundId: "r1" as OutboxEntry["roundId"],
		kind: "club",
		args: { shotId: "s1" as never, club: "7i" },
	});
	mockSocket = { isWebSocketConnected: true };
	await render();
	await act(async () => {});
	expect(mockSetClub).toHaveBeenCalledWith({ shotId: "s1", club: "7i" });
	expect(readOutbox("u1")).toEqual([]);
});

it("has nothing to set a club on for a mark it never stored", async () => {
	const outbox = await render();
	expect(outbox().pickClub("gone", "7i")).toBeNull();
});

it("sends live with signal and Convex signed in", async () => {
	mockSocket = { isWebSocketConnected: true };
	const outbox = await render();
	let admitted: unknown;
	await act(async () => {
		admitted = outbox().admit(mark);
	});
	expect(admitted).toMatchObject({ live: true });
});

it("queues a write asked to queue, though it could go live (APP-2160)", async () => {
	// Connected as the client reads it now; no replay runs from the render.
	mockSocketNow = { isWebSocketConnected: true };
	const outbox = await render();
	let admitted: unknown;
	await act(async () => {
		admitted = outbox().admit(mark, { queue: true });
	});
	expect(admitted).toMatchObject({ live: false, id: "m1" });
	expect(readOutbox("u1")[0]).not.toHaveProperty("held");
});

it("queues while Convex is signed out, though the socket is up", async () => {
	mockSocket = { isWebSocketConnected: true };
	mockAuth = { isAuthenticated: false, isLoading: false };
	const outbox = await render();
	expect(outbox().queueing).toBe(true);
	let admitted: unknown;
	await act(async () => {
		admitted = outbox().admit(mark);
	});
	expect(admitted).toMatchObject({ live: false, id: "m1" });
});

const finish: OutboxEntry = {
	id: "f1",
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
	kind: "finish",
	args: {},
};

describe("the finish that just landed (APP-2163)", () => {
	afterEach(() => {
		jest.useRealTimers();
	});

	it("names the round when the replay lands its finish, for SYNCED_MS", async () => {
		jest.useFakeTimers();
		appendEntry("u1", finish);
		mockSocket = { isWebSocketConnected: true };
		const outbox = await render();
		await act(async () => {});
		expect(mockFinish).toHaveBeenCalled();
		expect(readOutbox("u1")).toEqual([]);
		expect(outbox().justSettled).toBe("r1");
		await act(async () => {
			jest.advanceTimersByTime(SYNCED_MS);
		});
		expect(outbox().justSettled).toBeNull();
	});

	it("names the round when a late live answer lands its finish", async () => {
		// The socket drops right after the write went live: no replay runs.
		mockSocketNow = { isWebSocketConnected: true };
		const outbox = await render();
		let id: string | null = null;
		await act(async () => {
			({ id } = outbox().admit(finish));
		});
		expect(id).toBe("f1");
		await act(async () => {
			outbox().release("f1");
		});
		expect(outbox().justSettled).toBeNull();
		await act(async () => {
			outbox().settle("f1", {});
		});
		expect(outbox().justSettled).toBe("r1");
	});

	it("names nothing for a finish answered live in time", async () => {
		mockSocketNow = { isWebSocketConnected: true };
		const outbox = await render();
		await act(async () => {
			outbox().admit(finish);
		});
		await act(async () => {
			outbox().settle("f1", {});
		});
		expect(readOutbox("u1")).toEqual([]);
		expect(outbox().justSettled).toBeNull();
	});

	it("names nothing for a finish whose round was deleted", async () => {
		appendEntry("u1", finish);
		const outbox = await render();
		await act(async () => {
			outbox().settle("f1", { refused: "gone" });
		});
		expect(readOutbox("u1")).toEqual([]);
		expect(outbox().justSettled).toBeNull();
	});
});
