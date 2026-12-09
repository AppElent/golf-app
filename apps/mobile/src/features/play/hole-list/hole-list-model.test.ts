import { playingOrder } from "@fairway/core/round";
import { en } from "../../../i18n/messages/en";
import { nl } from "../../../i18n/messages/nl";
import {
	averageValues,
	holeListSections,
	holeRowLabel,
} from "./hole-list-model";

const card = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => ({
		ref: String(from + i),
		par: 4,
		strokeIndex: i + 1,
	}));
const full = card(1, 18);
const comma = (n: number) => n.toFixed(1).replace(".", ",");

describe("holeListSections", () => {
	const titles = (start: number, holes = full) =>
		holeListSections(playingOrder(holes.length, [], start), holes, nl).map(
			({ title, holeIndexes }) => [title, holeIndexes.length],
		);

	it("lists Out and then In", () => {
		expect(titles(0)).toEqual([
			["Uit · 1–9", 9],
			["In · 10–18", 9],
		]);
	});

	it("lists In first after a start on hole 10", () => {
		expect(titles(9)).toEqual([
			["In · 10–18", 9],
			["Uit · 1–9", 9],
		]);
	});

	it("follows a shotgun start within a nine", () => {
		expect(titles(4)).toEqual([
			["Uit · 5–9", 5],
			["In · 10–18", 9],
			["Uit · 1–4", 4],
		]);
	});

	it("does not split nine holes, whichever they are", () => {
		expect(titles(0, card(10, 18))).toEqual([[null, 9]]);
	});
});

describe("averageValues", () => {
	it("writes decimals and whole percentages, with a dash for no sample", () => {
		expect(
			averageValues(
				{ ref: "14", strokes: 5.1666, putts: 2, firPct: 0.5, girPct: 1 / 6 },
				comma,
			),
		).toEqual({ strokes: "5,2", putts: "2,0", fir: "50%", gir: "17%" });
		expect(
			averageValues(
				{ ref: "3", strokes: null, putts: null, firPct: null, girPct: null },
				comma,
			),
		).toEqual({ strokes: "–", putts: "–", fir: "–", gir: "–" });
	});
});

describe("holeRowLabel", () => {
	const base = {
		hole: { ref: "14", par: 4, strokeIndex: 6, lengthMeters: 359 },
		average: { ref: "14", strokes: 5.17, putts: 2, firPct: 0.5, girPct: 0.17 },
		current: true,
		units: "m" as const,
		decimal: comma,
		t: nl,
	};

	it("reads the whole row as one sentence per part", () => {
		expect(holeRowLabel(base)).toBe(
			"Hole 14, par 4, 359 meter, HCP 6. Gemiddeld 5,2 slagen, fairway 50 procent, green in regulation 17 procent, 2,0 putts. Je speelt deze hole.",
		);
	});

	it("leaves the averages out without history", () => {
		expect(
			holeRowLabel({ ...base, average: undefined, current: false, t: en }),
		).toBe("Hole 14, par 4, 359 meters, stroke index 6.");
	});

	it("skips a fairway on a par 3, a missing stat and an unknown length", () => {
		expect(
			holeRowLabel({
				...base,
				hole: { ref: "3", par: 3, strokeIndex: 17 },
				average: {
					ref: "3",
					strokes: 3.7,
					putts: null,
					firPct: 1,
					girPct: 0.5,
				},
				current: false,
			}),
		).toBe(
			"Hole 3, par 3, HCP 17. Gemiddeld 3,7 slagen, green in regulation 50 procent.",
		);
	});
});
