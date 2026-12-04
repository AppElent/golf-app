import { createWatchRevClock } from "./watch-context-rev";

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
		const earlier = createWatchRevClock(() => 1000);
		earlier();
		earlier();
		const later = createWatchRevClock(() => 2000);
		expect(later()).toBeGreaterThan(earlier());
	});
});
