import Storage from "expo-sqlite/kv-store";
import {
	createWatchRevClock,
	diskRevStore,
	WATCH_REV_KEY,
} from "./watch-context-rev";

/** The watch's rule (`ConfirmedEntry.isRetired`): a later read retires a save. */
const retires = (contextRev: number, savedRev: number) => contextRev > savedRev;

beforeEach(() => {
	(Storage as unknown as { __clear: () => void }).__clear();
});

describe("createWatchRevClock", () => {
	it("only goes up, within a millisecond and when the clock stands still", () => {
		let now = 1000;
		const next = createWatchRevClock(() => now);
		expect(next()).toBe(1000);
		expect(next()).toBe(1001);
		expect(next()).toBe(1002);
		now = 5000;
		expect(next()).toBe(5000);
		// A clock that runs back does not take the revision with it.
		now = 10;
		expect(next()).toBe(5001);
	});

	it("starts past the revisions of an earlier launch", () => {
		const earlier = createWatchRevClock(() => 1000, diskRevStore);
		earlier();
		earlier();
		const later = createWatchRevClock(() => 2000, diskRevStore);
		expect(later()).toBeGreaterThan(earlier());
	});

	it("after a relaunch with the clock set back, still retires an older save", () => {
		const before = createWatchRevClock(() => 50_000, diskRevStore);
		const saved = before(); // the watch keeps this save's revision
		// Relaunch: a fresh clock, the phone's time an hour earlier.
		const after = createWatchRevClock(() => 50_000 - 3_600_000, diskRevStore);
		const context = after();
		expect(context).toBeGreaterThan(saved);
		expect(retires(context, saved)).toBe(true);
	});

	it("falls back to the time when the store has nothing readable", () => {
		Storage.setItemSync(WATCH_REV_KEY, "not a number");
		const next = createWatchRevClock(() => 7000, diskRevStore);
		expect(next()).toBe(7000);
		expect(diskRevStore.read()).toBe(7000);
	});
});
