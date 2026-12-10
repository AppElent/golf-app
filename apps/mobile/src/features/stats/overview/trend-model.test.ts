import {
	PLOT_HEIGHT,
	roundsKey,
	scaleTicks,
	selectedIndex,
	slotAt,
	tickLabel,
	trendPlot,
} from "./trend-model";

describe("scaleTicks", () => {
	it("runs from the multiple of 5 below to the one above", () => {
		expect(scaleTicks([11.3, 22.8], 15)).toEqual([10, 15, 20, 25]);
		expect(scaleTicks([10, 25], 15)).toEqual([10, 15, 20, 25]);
	});
	it("is at least 10 apart", () => {
		expect(scaleTicks([16.1, 17.2], 15)).toEqual([15, 20, 25]);
		expect(scaleTicks([15, 15], 15)).toEqual([15, 20, 25]);
	});
	it("goes below zero for a plus handicap", () => {
		const ticks = scaleTicks([-6.2, 3], 15);
		expect(ticks).toEqual([-10, -5, 0, 5]);
		expect(ticks.map(tickLabel)).toEqual(["+10", "+5", "0", "5"]);
		expect(tickLabel(scaleTicks([-12, -3], 15)[3])).toBe("0");
	});
	it("takes a coarser step when the labels would touch", () => {
		expect(scaleTicks([2, 54], 15)).toEqual([0, 10, 20, 30, 40, 50, 60]);
		expect(scaleTicks([11.3, 22.8], 40)).toEqual([10, 20, 30]);
	});
});

describe("trendPlot", () => {
	const point = (differential: number, index: number | null) => ({
		differential,
		index,
	});

	it("gives every round an equal slot and puts low values on top", () => {
		const plot = trendPlot([point(10, null), point(20, null)], 200, 15);
		expect(plot.points.map((p) => p.x)).toEqual([50, 150]);
		expect(plot.points.map((p) => p.y)).toEqual([8, PLOT_HEIGHT - 8]);
		expect(plot.line).toBeNull();
		expect(plot.bandWidth).toBe(18);
	});
	it("draws one index as a short line on its point", () => {
		const plot = trendPlot(
			[point(20, null), point(10, null), point(20, 10)],
			300,
			15,
		);
		expect(plot.line).toBe("M236 8h28");
	});
	it("joins the indexes from the third round on", () => {
		const plot = trendPlot(
			[point(20, null), point(10, null), point(20, 10), point(20, 20)],
			400,
			15,
		);
		expect(plot.line).toBe(`M250 8L350 ${PLOT_HEIGHT - 8}`);
	});
	it("keeps an index below every differential inside the scale", () => {
		const plot = trendPlot(
			[point(11, null), point(12, null), point(13, 9)],
			300,
			15,
		);
		expect(plot.ticks[0].value).toBe(5);
	});
	it("narrows the band to the slot with 20 rounds", () => {
		const points = Array.from({ length: 20 }, () => point(15, 15));
		expect(trendPlot(points, 292, 15).bandWidth).toBeCloseTo(14.6);
	});
});

describe("slotAt", () => {
	it("is the nearest round, also past the ends", () => {
		expect(slotAt(0, 200, 20)).toBe(0);
		expect(slotAt(19, 200, 20)).toBe(1);
		expect(slotAt(199, 200, 20)).toBe(19);
		expect(slotAt(215, 200, 20)).toBe(19);
		expect(slotAt(-3, 200, 20)).toBe(0);
	});
});

describe("selectedIndex", () => {
	const points = ["a", "b", "c"].map((_id) => ({ round: { _id } }));
	it("is the latest round until one is picked", () => {
		expect(selectedIndex(points, null)).toBe(2);
		expect(selectedIndex(points, { rounds: roundsKey(points), index: 0 })).toBe(
			0,
		);
	});
	it("returns to the latest round when the rounds change", () => {
		const more = [...points, { round: { _id: "d" } }];
		expect(selectedIndex(more, { rounds: roundsKey(points), index: 0 })).toBe(
			3,
		);
	});
});
