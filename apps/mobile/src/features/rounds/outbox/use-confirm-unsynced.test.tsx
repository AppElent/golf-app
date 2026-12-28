/** Sign-out warns about scores still waiting to sync (APP-1244). */
import { act, renderHook } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import type { ReactNode } from "react";
import { LocaleProvider } from "../../../i18n";
import { type OutboxApi, OutboxContext } from "./outbox-context";
import type { OutboxEntry } from "./outbox-model";
import {
	appendEntry,
	readOutbox,
	resetOutboxMemory,
	settleEntry,
} from "./outbox-store";
import { useConfirmUnsynced } from "./use-confirm-unsynced";

const mockConfirm = jest.fn(async (_options: unknown) => true);
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));

const save = (id: string, holeIndex: number): OutboxEntry => ({
	id,
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
	kind: "saveHole",
	args: { holeIndex, scores: [{ playerIndex: 0, strokes: 4 }] },
});

function wrapper(entries: OutboxEntry[]) {
	const outbox = {
		account: "u1",
		entries,
		connected: false,
		queueing: true,
		sending: false,
		synced: false,
		justSettled: null,
		admit: jest.fn(() => ({ live: false, id: null })),
		release: jest.fn(),
		pickClub: jest.fn((): "pending" | string | null => "pending"),
		tellConflicts: jest.fn(),
		settle: jest.fn(() => true),
	} satisfies OutboxApi;
	return ({ children }: { children: ReactNode }) => (
		<LocaleProvider>
			<OutboxContext.Provider value={outbox}>{children}</OutboxContext.Provider>
		</LocaleProvider>
	);
}

beforeEach(() => {
	jest.clearAllMocks();
	(Storage as unknown as { __clear: () => void }).__clear();
	resetOutboxMemory();
});

it("signs out without asking when nothing waits", async () => {
	const { result } = await renderHook(() => useConfirmUnsynced(), {
		wrapper: wrapper([]),
	});
	await expect(result.current()).resolves.toEqual(expect.any(Function));
	expect(mockConfirm).not.toHaveBeenCalled();
});

it("asks with the number of holes, and discards them when confirmed", async () => {
	const entries = [save("a", 0), save("b", 1), save("c", 1)];
	for (const entry of entries) appendEntry("u1", entry);
	const { result } = await renderHook(() => useConfirmUnsynced(), {
		wrapper: wrapper(entries),
	});
	let discard: (() => void) | null = null;
	await act(async () => {
		discard = await result.current();
	});
	expect(mockConfirm).toHaveBeenCalledWith({
		title: "2 holes not sent yet",
		message: "They are only on this phone. Signing out loses them.",
		confirmLabel: "Discard 2 unsynced holes",
		destructive: true,
	});
	// Kept until sign-out succeeded: a failed sign-out loses nothing.
	expect(readOutbox("u1")).toHaveLength(3);
	(discard as unknown as () => void)();
	expect(readOutbox("u1")).toEqual([]);
});

it("keeps them and stays signed in when cancelled", async () => {
	mockConfirm.mockResolvedValueOnce(false);
	appendEntry("u1", save("a", 0));
	const { result } = await renderHook(() => useConfirmUnsynced(), {
		wrapper: wrapper([save("a", 0)]),
	});
	let discard: unknown = "unset";
	await act(async () => {
		discard = await result.current();
	});
	expect(discard).toBeNull();
	expect(readOutbox("u1")).toHaveLength(1);
});

it("asks about a write whose live request is still out", async () => {
	// Held: the screens don't count it, but it exists only on this phone.
	appendEntry("u1", { ...save("w", 0), held: true });
	const { result } = await renderHook(() => useConfirmUnsynced(), {
		wrapper: wrapper([]),
	});
	await act(async () => {
		await result.current();
	});
	expect(mockConfirm).toHaveBeenCalledTimes(1);
});

it("keeps a write that arrived while the sign-out was under way", async () => {
	appendEntry("u1", save("a", 0));
	const { result } = await renderHook(() => useConfirmUnsynced(), {
		wrapper: wrapper([save("a", 0)]),
	});
	let discard: (() => void) | null = null;
	await act(async () => {
		discard = await result.current();
	});
	// A Watch save lands before sign-out returns.
	appendEntry("u1", save("w", 1));
	(discard as unknown as () => void)();
	expect(readOutbox("u1").map((entry) => entry.id)).toEqual(["w"]);
});

it("discards the club a warned mark left when it was stored meanwhile", async () => {
	const mark: OutboxEntry = {
		id: "m1",
		at: 1,
		roundId: "r1" as OutboxEntry["roundId"],
		kind: "mark",
		args: { holeIndex: 0, position: { lat: 52, lng: 4 }, markedAt: 1 },
		club: "7i",
	};
	appendEntry("u1", mark);
	const { result } = await renderHook(() => useConfirmUnsynced(), {
		wrapper: wrapper([mark]),
	});
	let discard: (() => void) | null = null;
	await act(async () => {
		discard = await result.current();
	});
	// Stored before sign-out returned: its club waits as its own entry.
	settleEntry(
		"u1",
		"m1",
		new Map([
			[
				"m1",
				{
					id: "m1-club-x",
					at: 2,
					roundId: mark.roundId,
					kind: "club",
					args: { shotId: "s1" as never, club: "7i" },
				},
			],
		]),
	);
	(discard as unknown as () => void)();
	expect(readOutbox("u1")).toEqual([]);
});
