import type { HoleAnchors } from "@fairway/core/hole-view";
import { Platform } from "react-native";

const mockInstance = { update: jest.fn(), end: jest.fn() };
const mockFactory = {
	start: jest.fn(() => mockInstance),
	getInstances: jest.fn((): unknown[] => []),
};
const mockLoadActivity = jest.fn(() => ({
	__esModule: true,
	default: mockFactory,
}));
jest.mock("./hole-activity", () => mockLoadActivity());
const mockReportRefused = jest.fn();
jest.mock("../../../monitoring/report", () => ({
	reportLiveCardRefused: (reason: string) => mockReportRefused(reason),
}));

// ~111 m per 0.001° latitude: the green 0.003° north of the tee.
const anchors = {
	tee: { lat: 52, lng: 5 },
	green: { lat: 52.003, lng: 5 },
} as HoleAnchors;
const hole = (n: string, score = "") => ({
	anchors,
	props: {
		hole: `Hole ${n}`,
		holeShort: n,
		detail: "Par 4 · Welderen",
		par: "Par 4",
		score,
		unit: "m",
		frontLabel: "F",
		centerLabel: "C",
		backLabel: "B",
	},
	format: (m: number) => String(Math.round(m)),
	url: "fairway://play",
	accepts: (p: { lat: number }) => p.lat < 52.01,
});

let live: typeof import("./live-hole");
beforeEach(() => {
	jest.resetModules();
	jest.clearAllMocks();
	mockInstance.update.mockResolvedValue(undefined);
	mockInstance.end.mockResolvedValue(undefined);
	mockFactory.getInstances.mockReturnValue([]);
	// The throttle's timer and clock: faked so nothing outlives a test.
	jest.useFakeTimers();
	Platform.OS = "ios";
	live = require("./live-hole");
});
afterEach(() => jest.useRealTimers());

it("starts with the distances once there is a hole and a position", () => {
	live.setLiveHole(hole("1"));
	expect(mockFactory.start).not.toHaveBeenCalled();
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockFactory.start).toHaveBeenCalledWith(
		expect.objectContaining({ hole: "Hole 1", center: "334" }),
		"fairway://play",
	);
});

it("never starts from the background, but updates there", () => {
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "background");
	expect(mockFactory.start).not.toHaveBeenCalled();
	live.liveHolePosition({ lat: 52.001, lng: 5 }, "foreground");
	expect(mockFactory.start).toHaveBeenCalledTimes(1);
	jest.advanceTimersByTime(5000);
	live.liveHolePosition({ lat: 52.0025, lng: 5 }, "background");
	expect(mockInstance.update).toHaveBeenLastCalledWith(
		expect.objectContaining({ center: "56" }),
	);
});

it("does nothing without a hole, and ends the activity on null", () => {
	live.setLiveHole(null);
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockFactory.start).not.toHaveBeenCalled();
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "foreground");
	live.setLiveHole(null);
	expect(mockInstance.end).toHaveBeenCalledWith("immediate");
});

it("takes over an activity left by an earlier launch, ending any others", () => {
	const extra = { update: jest.fn(), end: jest.fn(async () => {}) };
	mockFactory.getInstances.mockReturnValue([mockInstance, extra]);
	live.setLiveHole(hole("2"));
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockFactory.start).not.toHaveBeenCalled();
	expect(mockInstance.update).toHaveBeenCalledWith(
		expect.objectContaining({ hole: "Hole 2" }),
	);
	expect(mockInstance.end).not.toHaveBeenCalled();
	expect(extra.end).toHaveBeenCalledWith("immediate");
});

it("lands a throttled fix once the interval is over", () => {
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "foreground");
	live.liveHolePosition({ lat: 52.0025, lng: 5 }, "foreground");
	expect(mockInstance.update).not.toHaveBeenCalled();
	jest.advanceTimersByTime(2000);
	expect(mockInstance.update).toHaveBeenLastCalledWith(
		expect.objectContaining({ center: "56" }),
	);
});

it("ignores fixes away from the hole", () => {
	live.setLiveHole(hole("1"));
	live.liveHolePosition({ lat: 52.5, lng: 5 }, "foreground");
	expect(mockFactory.start).not.toHaveBeenCalled();
});

it("shows a new hole at once, only with a fix it accepts", () => {
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "foreground");
	jest.clearAllMocks();
	live.setLiveHole({ ...hole("2"), accepts: () => false });
	expect(mockInstance.update).not.toHaveBeenCalled();
	live.setLiveHole(hole("3"));
	expect(mockInstance.update).toHaveBeenCalledWith(
		expect.objectContaining({ hole: "Hole 3" }),
	);
});

it("carries par and the score so far into the activity", () => {
	live.setLiveHole(hole("4", "+2"));
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockFactory.start).toHaveBeenCalledWith(
		expect.objectContaining({ par: "Par 4", score: "+2", unit: "m" }),
		"fairway://play",
	);
});

it("shows a hole scored on the phone at once, on the same hole", () => {
	live.setLiveHole(hole("4", ""));
	live.liveHolePosition(anchors.tee, "foreground");
	// Inside the throttle interval: a new score still lands at once.
	live.setLiveHole(hole("4", "+1"));
	expect(mockInstance.update).toHaveBeenLastCalledWith(
		expect.objectContaining({ hole: "Hole 4", score: "+1" }),
	);
	mockInstance.update.mockClear();
	live.setLiveHole(hole("4", "+1"));
	expect(mockInstance.update).not.toHaveBeenCalled();
});

/** A native expo-widgets error, as it reaches JS. */
const refusal = (code: string) =>
	Object.assign(new Error("Failed at 52.0012, 5.0034"), { code });

it("reports a refused start by its class, and tries again on the next fix", () => {
	mockFactory.start.mockImplementationOnce(() => {
		throw refusal("ERR_START_LIVE_ACTIVITY");
	});
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockReportRefused.mock.calls).toEqual([["ERR_START_LIVE_ACTIVITY"]]);

	// The same distances: a refused card was never shown.
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockFactory.start).toHaveBeenCalledTimes(2);
	expect(mockReportRefused).toHaveBeenCalledTimes(1);
});

it("does not report Live Activities the user switched off", () => {
	mockFactory.start.mockImplementationOnce(() => {
		throw refusal("ERR_LIVE_ACTIVITIES_NOT_SUPPORTED");
	});
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockFactory.start).toHaveBeenCalledTimes(1);
	expect(mockReportRefused).not.toHaveBeenCalled();
});

it("does nothing on Android", () => {
	Platform.OS = "android";
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "foreground");
	expect(mockLoadActivity).not.toHaveBeenCalled();
	expect(mockFactory.start).not.toHaveBeenCalled();
});

it("forgets the last fix when the activity ends", () => {
	live.setLiveHole(hole("1"));
	live.liveHolePosition(anchors.tee, "foreground");
	live.setLiveHole(null);
	jest.clearAllMocks();
	live.setLiveHole(hole("1"));
	expect(mockFactory.start).not.toHaveBeenCalled();
});

describe("while a round is being abandoned (APP-1511)", () => {
	/** An abandon that has not settled yet. */
	const startAbandon = () => {
		let settle = { succeed: () => {}, fail: () => {} };
		const done = live
			.withoutLiveHole(
				() =>
					new Promise<void>((resolve, reject) => {
						settle = {
							succeed: resolve,
							fail: () => reject(new Error("offline")),
						};
					}),
			)
			.catch((error: Error) => error.message);
		return { ...settle, done };
	};
	const showCard = () => {
		live.setLiveHole(hole("1"));
		live.liveHolePosition(anchors.tee, "foreground");
		expect(mockFactory.start).toHaveBeenCalledTimes(1);
		jest.clearAllMocks();
	};

	it("ends the card and keeps it away, whatever Play sends", () => {
		showCard();
		// Throttled: its timer must not bring the card back either.
		live.liveHolePosition({ lat: 52.0025, lng: 5 }, "foreground");
		startAbandon();
		expect(mockInstance.end).toHaveBeenCalledWith("immediate");
		live.liveHolePosition(anchors.tee, "foreground");
		live.liveHolePosition(anchors.tee, "background");
		live.setLiveHole(hole("1", "+1"));
		jest.advanceTimersByTime(5000);
		expect(mockFactory.start).not.toHaveBeenCalled();
		expect(mockInstance.update).not.toHaveBeenCalled();
	});

	it("ends a card left by an earlier launch, without Play", () => {
		mockFactory.getInstances.mockReturnValue([mockInstance]);
		startAbandon();
		expect(mockInstance.end).toHaveBeenCalledWith("immediate");
	});

	it("brings the card back on the next fix after a failure", async () => {
		showCard();
		const { fail, done } = startAbandon();
		live.setLiveHole(hole("1", "+1"));
		fail();
		expect(await done).toBe("offline");
		expect(mockFactory.start).not.toHaveBeenCalled();
		live.liveHolePosition(anchors.tee, "foreground");
		expect(mockFactory.start).toHaveBeenCalledWith(
			expect.objectContaining({ hole: "Hole 1", score: "+1" }),
			"fairway://play",
		);
	});

	it("leaves no card after a success, and the next round gets one", async () => {
		showCard();
		const { succeed, done } = startAbandon();
		succeed();
		await done;
		// Play is still closing and passes on one more fix.
		live.liveHolePosition(anchors.tee, "foreground");
		expect(mockFactory.start).not.toHaveBeenCalled();
		live.setLiveHole(null);
		live.setLiveHole(hole("2"));
		live.liveHolePosition(anchors.tee, "foreground");
		expect(mockFactory.start).toHaveBeenCalledTimes(1);
	});

	it("waits for the last of two abandons", async () => {
		showCard();
		const first = startAbandon();
		const second = startAbandon();
		first.fail();
		await first.done;
		live.liveHolePosition(anchors.tee, "foreground");
		expect(mockFactory.start).not.toHaveBeenCalled();
		second.fail();
		await second.done;
		live.liveHolePosition(anchors.tee, "foreground");
		expect(mockFactory.start).toHaveBeenCalledTimes(1);
	});

	it("abandons on Android too, where there is no card", async () => {
		Platform.OS = "android";
		const abandon = jest.fn(async () => "done");
		await expect(live.withoutLiveHole(abandon)).resolves.toBe("done");
		expect(mockFactory.getInstances).not.toHaveBeenCalled();
	});
});

it("updates the adjustment while stationary, recalculates while locked and clears it without conditions", () => {
	const current = hole("1");
	live.setLiveHole(current);
	live.liveHolePosition(anchors.tee, "foreground");
	live.setLiveHole({
		...current,
		playsLike: (position) => (position.lat === 52 ? "plays 350" : "plays 235"),
	});
	expect(mockInstance.update).toHaveBeenLastCalledWith(
		expect.objectContaining({ center: "334", playsLike: "plays 350" }),
	);
	jest.advanceTimersByTime(2000);
	live.liveHolePosition({ lat: 52.001, lng: 5 }, "background");
	expect(mockInstance.update).toHaveBeenLastCalledWith(
		expect.objectContaining({ center: "222", playsLike: "plays 235" }),
	);
	live.setLiveHole(current);
	expect(mockInstance.update).toHaveBeenLastCalledWith(
		expect.objectContaining({ center: "222", playsLike: undefined }),
	);
});
