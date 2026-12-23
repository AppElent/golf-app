import type { Messages } from "../../../i18n/messages/en";
import {
	markCounts,
	roundTiles,
	scoreFigures,
	shareCardStats,
	shareFileName,
	shareMessage,
} from "./round-detail-model";

/** Stand-in copy: these tests are about which figures appear, not the wording. */
const copy = {
	score: "Score",
	toPar: "To par",
	teamScore: "Team score",
	net: "Net",
	points: "Points",
	differential: "Differential",
	differentialNine: "9-hole differential",
	putts: "Putts",
	fairways: "Fairways",
	greens: "Greens",
	markShort: {
		albatross: "Albatross+",
		eagle: "Eagle",
		birdie: "Birdie",
		par: "Par",
		bogey: "Bogey",
		double: "Double",
	},
	shareFooter: "Shared from Fairway",
} as unknown as Messages["rounds"];

type TilesInput = Parameters<typeof roundTiles>[0];

const tiles = (over: Partial<TilesInput> = {}) =>
	roundTiles({
		owner: { scored: 18, total: 90, toPar: "+18", points: 30 },
		recap: { net: 72, netToPar: 0 },
		extra: { putts: 34, firEligible: 14, firMade: 8, girHoles: 18, girMade: 6 },
		format: "stroke",
		holeCount: 18,
		differential: 15.3,
		decimal: (n) => n.toFixed(1),
		vsPar: (n) => (n === 0 ? "E" : `+${n}`),
		copy,
		...over,
	});

const net = { label: "Net", value: "72", sub: "E" };
const differential = { label: "Differential", value: "15.3" };
const putts = { label: "Putts", value: "34" };
const fairways = { label: "Fairways", value: "8/14" };
const greens = { label: "Greens", value: "6/18" };
const noExtras = {
	putts: null,
	firEligible: 0,
	firMade: 0,
	girHoles: 0,
	girMade: 0,
};

describe("roundTiles", () => {
	it("leads a stroke round with its score, then net and the rest, without points", () => {
		const result = tiles();
		expect(result.score).toEqual({ label: "Score", value: "90" });
		expect(result.toPar).toEqual({ label: "To par", value: "+18" });
		expect(result.stats).toEqual([net, differential, putts, fairways, greens]);
	});

	it("adds points after net for a stableford round", () => {
		expect(tiles({ format: "stableford" }).stats).toEqual([
			net,
			{ label: "Points", value: "30" },
			differential,
			putts,
			fairways,
			greens,
		]);
	});

	it("names the differential of a 9-hole round", () => {
		expect(tiles({ holeCount: 9 }).stats[1].label).toBe("9-hole differential");
	});

	it("names the differential of a round finished early as estimated", () => {
		expect(tiles({ completedHoles: 12 }).stats[1].label).toBe(
			"9-hole differential",
		);
	});

	it("leaves out what the round does not have", () => {
		expect(
			tiles({
				recap: { net: null, netToPar: null },
				differential: null,
				extra: noExtras,
			}).stats,
		).toEqual([]);
		expect(tiles({ differential: undefined }).stats).not.toContainEqual(
			differential,
		);
	});

	it("keeps a figure that is zero", () => {
		const result = tiles({
			differential: 0,
			extra: { ...noExtras, putts: 0 },
			recap: { net: 0, netToPar: -72 },
			format: "stableford",
			owner: { scored: 18, total: 90, toPar: "+18", points: 0 },
		});
		expect(result.stats.map((tile) => tile.value)).toEqual([
			"0",
			"0",
			"0.0",
			"0",
		]);
	});

	it("shows a dash before anything is scored", () => {
		const result = tiles({
			owner: { scored: 0, total: 0, toPar: null, points: 0 },
		});
		expect(result.score.value).toBe("–");
		expect(result.toPar.value).toBe("–");
	});
});

describe("shareCardStats", () => {
	it("has room for the first three stats", () => {
		expect(shareCardStats(tiles())).toEqual([net, differential, putts]);
	});

	it("keeps the points of a stableford round", () => {
		expect(shareCardStats(tiles({ format: "stableford" }))).toEqual([
			net,
			{ label: "Points", value: "30" },
			differential,
		]);
	});
});

describe("scoreFigures", () => {
	const figures = (
		over: Partial<Parameters<typeof scoreFigures>[0]> = {},
		input: Partial<TilesInput> = {},
	) =>
		scoreFigures({
			tiles: tiles(input),
			format: input.format ?? "stroke",
			scored: 18,
			holes: 18,
			pickedUp: 0,
			copy,
			...over,
		});

	it("leads with score and to-par", () => {
		expect(figures()).toEqual({
			figures: [
				{ label: "Score", value: "90" },
				{ label: "To par", value: "+18" },
			],
			partial: null,
			stats: [net, differential, putts, fairways, greens],
		});
	});

	it("leads a stableford round with score and points, and shows each once", () => {
		expect(figures({}, { format: "stableford" })).toEqual({
			figures: [
				{ label: "Score", value: "90", sub: "+18" },
				{ label: "Points", value: "30" },
			],
			partial: null,
			stats: [net, differential, putts, fairways, greens],
		});
	});

	it("names a scramble's score after the team", () => {
		expect(
			figures({}, { format: "scramble" }).figures.map(({ label }) => label),
		).toEqual(["Team score", "To par"]);
	});

	it("says over how many holes the score is", () => {
		expect(figures({ scored: 17, pickedUp: 1 }).partial).toEqual({
			scored: 17,
			holes: 18,
			pickedUp: 1,
		});
	});

	it("has dashes and nothing else before the first score", () => {
		expect(
			figures(
				{ scored: 0, pickedUp: 1 },
				{
					format: "stableford",
					owner: { scored: 0, total: 0, toPar: null, points: 0 },
				},
			),
		).toEqual({
			figures: [
				{ label: "Score", value: "–" },
				{ label: "Points", value: "–" },
			],
			partial: null,
			stats: [],
		});
	});
});

describe("markCounts", () => {
	it("lists the results a round has, best first", () => {
		expect(
			markCounts(
				{ double: 2, bogey: 5, par: 10, birdie: 1, eagle: 1, albatross: 1 },
				copy.markShort,
			),
		).toEqual([
			{ label: "Albatross+", count: 1 },
			{ label: "Eagle", count: 1 },
			{ label: "Birdie", count: 1 },
			{ label: "Par", count: 10 },
			{ label: "Bogey", count: 5 },
			{ label: "Double", count: 2 },
		]);
	});
});

describe("shareMessage", () => {
	const base = {
		courseName: "Welderen",
		detail: "Saturday · Yellow",
		ninesText: "Out 45 · In 45",
		marks: { albatross: 0, eagle: 0, birdie: 1, par: 10, bogey: 5, double: 2 },
		game: null,
		copy,
	};

	it("puts a personal best under the heading (APP-1250)", () => {
		expect(
			shareMessage({
				...base,
				tiles: tiles(),
				highlight: "Best 18 holes ever: 90",
			})
				.split("\n")
				.slice(0, 4),
		).toEqual([
			"⛳ Welderen",
			"Saturday · Yellow",
			"🏆 Best 18 holes ever: 90",
			"",
		]);
	});

	it("spreads a full round over its lines", () => {
		expect(shareMessage({ ...base, tiles: tiles() }).split("\n")).toEqual([
			"⛳ Welderen",
			"Saturday · Yellow",
			"",
			"Score 90 · To par +18 · Net 72 (E) · Differential 15.3",
			"Out 45 · In 45",
			"Birdie 1 · Par 10 · Bogey 5 · Double 2",
			"Putts 34 · Fairways 8/14 · Greens 6/18",
			"",
			"Shared from Fairway",
		]);
	});

	it("keeps the points of a stableford round on the headline", () => {
		expect(
			shareMessage({
				...base,
				tiles: tiles({ format: "stableford" }),
			}).split("\n"),
		).toEqual([
			"⛳ Welderen",
			"Saturday · Yellow",
			"",
			"Score 90 · To par +18 · Net 72 (E) · Points 30",
			"Out 45 · In 45",
			"Birdie 1 · Par 10 · Bogey 5 · Double 2",
			"Differential 15.3 · Putts 34 · Fairways 8/14 · Greens 6/18",
			"",
			"Shared from Fairway",
		]);
	});

	it("puts how a game ended first", () => {
		const game = { title: "Eric beats Jan 3&2", sub: "Match play net" };
		expect(
			shareMessage({ ...base, game, tiles: tiles() })
				.split("\n")
				.slice(1, 5),
		).toEqual(["Saturday · Yellow", game.title, game.sub, ""]);
	});

	it("moves the next stats up when a round has no net or points", () => {
		const noNet = tiles({ recap: { net: null, netToPar: null } });
		expect(shareMessage({ ...base, tiles: noNet }).split("\n")).toEqual([
			"⛳ Welderen",
			"Saturday · Yellow",
			"",
			"Score 90 · To par +18 · Differential 15.3 · Putts 34",
			"Out 45 · In 45",
			"Birdie 1 · Par 10 · Bogey 5 · Double 2",
			"Fairways 8/14 · Greens 6/18",
			"",
			"Shared from Fairway",
		]);
	});

	it("has no nines line for 9 holes and no stats line without stats to spare", () => {
		const bare = tiles({
			recap: { net: null, netToPar: null },
			differential: null,
			extra: noExtras,
		});
		expect(
			shareMessage({ ...base, ninesText: null, tiles: bare }).split("\n"),
		).toEqual([
			"⛳ Welderen",
			"Saturday · Yellow",
			"",
			"Score 90 · To par +18",
			"Birdie 1 · Par 10 · Bogey 5 · Double 2",
			"",
			"Shared from Fairway",
		]);
	});
});

describe("shareFileName", () => {
	// Local-time dates: the name carries the round's day where it was played.
	const sat = new Date(2026, 10, 14, 9, 30);

	it("names the image after the course and the round's day", () => {
		expect(shareFileName("De Oosterhoutse", sat)).toBe(
			"Fairway-de-oosterhoutse-2026-11-14.png",
		);
	});

	it("pads month and day and uses the local day, not UTC", () => {
		expect(shareFileName("Welderen", new Date(2026, 0, 5, 23, 59))).toBe(
			"Fairway-welderen-2026-01-05.png",
		);
		expect(shareFileName("Welderen", new Date(2026, 0, 6, 0, 1))).toBe(
			"Fairway-welderen-2026-01-06.png",
		);
	});

	it("drops accents and turns punctuation and spaces into single dashes", () => {
		expect(
			shareFileName("  Golfclub Ŝ-Hertogenbosch / Nine 'Zuid'  ", sat),
		).toBe("Fairway-golfclub-s-hertogenbosch-nine-zuid-2026-11-14.png");
		expect(shareFileName("Château d'Augerville", sat)).toBe(
			"Fairway-chateau-d-augerville-2026-11-14.png",
		);
	});

	it("spells out letters that have no accent to drop", () => {
		expect(shareFileName("Großer Golfclub Søllerød", sat)).toBe(
			"Fairway-grosser-golfclub-sollerod-2026-11-14.png",
		);
		expect(shareFileName("Łódź Æbeltoft", sat)).toBe(
			"Fairway-lodz-aebeltoft-2026-11-14.png",
		);
		expect(shareFileName("Kılıç Golf", sat)).toBe(
			"Fairway-kilic-golf-2026-11-14.png",
		);
	});

	it("leaves the course out when nothing of it survives", () => {
		expect(shareFileName("", sat)).toBe("Fairway-2026-11-14.png");
		expect(shareFileName("ゴルフ場 ⛳", sat)).toBe("Fairway-2026-11-14.png");
	});

	it("caps the course part at 40 characters on a word boundary", () => {
		const name = shareFileName(
			"The Royal and Ancient Golf Club of Saint Andrews Old Course",
			sat,
		);
		expect(name).toBe(
			"Fairway-the-royal-and-ancient-golf-club-of-saint-2026-11-14.png",
		);
		expect(shareFileName("x".repeat(60), sat)).toBe(
			`Fairway-${"x".repeat(40)}-2026-11-14.png`,
		);
	});
});
