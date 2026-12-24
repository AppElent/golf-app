/** The outbox survives an app kill and stays per account (APP-1244). */
import Storage from "expo-sqlite/kv-store";
import type { OutboxEntry } from "./outbox-model";
import { MAX_ENTRIES } from "./outbox-model";
import {
	appendEntry,
	clearOutbox,
	discardEntries,
	readOutbox,
	releaseHold,
	resetOutboxMemory,
	settleEntry,
	updateEntry,
} from "./outbox-store";

const entry = (id: string): OutboxEntry => ({
	id,
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
	kind: "saveHole",
	args: { holeIndex: 0, scores: [{ playerIndex: 0, strokes: 4 }] },
});

beforeEach(() => {
	(Storage as unknown as { __clear: () => void }).__clear();
	resetOutboxMemory();
});

it("reads back what it wrote after the app was killed", () => {
	appendEntry("u1", entry("a"));
	appendEntry("u1", entry("b"));
	resetOutboxMemory();
	expect(readOutbox("u1").map((e) => e.id)).toEqual(["a", "b"]);
});

it("keeps each account's list apart", () => {
	appendEntry("u1", entry("a"));
	expect(readOutbox("u2")).toEqual([]);
	expect(readOutbox(null)).toEqual([]);
});

it("stores an entry once, whatever the retries", () => {
	appendEntry("u1", entry("a"));
	expect(appendEntry("u1", entry("a"))).toBe("added");
	expect(readOutbox("u1")).toHaveLength(1);
});

it("refuses an entry once full", () => {
	for (let i = 0; i < MAX_ENTRIES; i++) appendEntry("u1", entry(`e${i}`));
	expect(appendEntry("u1", entry("over"))).toBe("full");
	expect(readOutbox("u1")).toHaveLength(MAX_ENTRIES);
});

it("updates, removes and clears, also on disk", () => {
	appendEntry("u1", entry("a"));
	appendEntry("u1", entry("b"));
	updateEntry("u1", "a", (e) => ({ ...e, at: 9 }));
	expect(settleEntry("u1", "b")).toMatchObject({ id: "b" });
	expect(settleEntry("u1", "b")).toBeNull();
	resetOutboxMemory();
	expect(readOutbox("u1")).toEqual([{ ...entry("a"), at: 9 }]);
	clearOutbox("u1");
	resetOutboxMemory();
	expect(readOutbox("u1")).toEqual([]);
});

it("removes a settled entry and changes the ones behind it in one write", () => {
	appendEntry("u1", entry("a"));
	appendEntry("u1", entry("b"));
	appendEntry("u1", entry("c"));
	const spy = jest.spyOn(Storage, "setItemSync");
	settleEntry(
		"u1",
		"a",
		new Map([
			["b", null],
			["c", { ...entry("c"), at: 7 }],
		]),
	);
	expect(spy).toHaveBeenCalledTimes(1);
	spy.mockRestore();
	resetOutboxMemory();
	expect(readOutbox("u1")).toEqual([{ ...entry("c"), at: 7 }]);
});

it("reads a damaged list as empty", () => {
	Storage.setItemSync("fairway.outbox.v1:u1", "{not json");
	expect(readOutbox("u1")).toEqual([]);
});

it("keeps nothing and says so when the disk refuses the write", () => {
	appendEntry("u1", entry("a"));
	const spy = jest.spyOn(Storage, "setItemSync").mockImplementationOnce(() => {
		throw new Error("disk full");
	});
	expect(appendEntry("u1", entry("b"))).toBe("failed");
	spy.mockRestore();
	expect(readOutbox("u1").map((e) => e.id)).toEqual(["a"]);
});

it("leaves an entry as it was when the disk refuses its change", () => {
	appendEntry("u1", entry("a"));
	const spy = jest.spyOn(Storage, "setItemSync").mockImplementationOnce(() => {
		throw new Error("disk full");
	});
	expect(updateEntry("u1", "a", (e) => ({ ...e, at: 99 }))).toBe(false);
	spy.mockRestore();
	expect(readOutbox("u1")).toEqual([entry("a")]);
});

it("releases a hold in memory even when the disk refuses", () => {
	appendEntry("u1", { ...entry("a"), held: true });
	const spy = jest.spyOn(Storage, "setItemSync").mockImplementationOnce(() => {
		throw new Error("disk full");
	});
	releaseHold("u1", "a");
	spy.mockRestore();
	expect(readOutbox("u1")).toEqual([entry("a")]);
});

it("keeps in memory what the disk still has when a discard is refused", () => {
	appendEntry("u1", entry("a"));
	appendEntry("u1", entry("b"));
	const spy = jest.spyOn(Storage, "setItemSync").mockImplementationOnce(() => {
		throw new Error("disk full");
	});
	expect(discardEntries("u1", new Set(["a"]))).toBe(false);
	spy.mockRestore();
	expect(readOutbox("u1").map((e) => e.id)).toEqual(["a", "b"]);
});

it("forgets a hold after the app was killed", () => {
	appendEntry("u1", { ...entry("a"), held: true });
	expect(readOutbox("u1")[0]?.held).toBe(true);
	resetOutboxMemory();
	expect(readOutbox("u1")).toEqual([entry("a")]);
});
