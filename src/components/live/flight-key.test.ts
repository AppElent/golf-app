import { afterEach, expect, it, vi } from "vitest";
import { nextFlightKey, writeFlightKey } from "./flight-key";

// This jsdom build has no Web Storage.
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k),
});
afterEach(() => store.clear());

const OLD = "0".repeat(32);
const NEW = "f".repeat(32);

it("forgets a rejected key", () => {
	writeFlightKey("K7M4QP", OLD);
	expect(nextFlightKey("K7M4QP", OLD)).toBeNull();
});

it("keeps a newer key another tab stored meanwhile", () => {
	writeFlightKey("K7M4QP", NEW);
	expect(nextFlightKey("K7M4QP", OLD)).toBe(NEW);
});
