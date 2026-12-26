import type { RoundRecap } from "@fairway/core/recap";
import type { RoundFormat } from "@fairway/core/round";
import { RESULT_BUCKETS } from "@fairway/core/scoring";
import type { Messages } from "../../../i18n/messages/en";
import type { GameBox } from "../formats/game-text";

export interface RoundTile {
	label: string;
	value: string;
	sub?: string;
}

/**
 * A round's figures. The share text and the share image take the first of
 * `stats`, so their order is what a shared round shows.
 */
export interface RoundTiles {
	score: RoundTile;
	toPar: RoundTile;
	/** Also in `stats`; null outside stableford. */
	points: RoundTile | null;
	stats: RoundTile[];
}

type RoundsCopy = Messages["rounds"];

/** How many stats the share image has room for. */
const SHARE_CARD_STATS = 3;
/** How many stats join the score and to-par on the share text's headline. */
const SHARE_HEADLINE_STATS = 2;

export function differentialLabel(
	holeCount: number,
	completedHoles: number,
	copy: RoundsCopy,
) {
	return holeCount === 9 || completedHoles < holeCount
		? copy.differentialNine
		: copy.differential;
}

export function roundTiles({
	owner,
	recap,
	extra,
	format,
	holeCount,
	completedHoles = holeCount,
	differential,
	decimal,
	vsPar,
	copy,
}: {
	owner: {
		scored: number;
		total: number;
		toPar: string | null;
		points: number;
	};
	recap: Pick<RoundRecap, "net" | "netToPar">;
	extra: {
		putts: number | null;
		firEligible: number;
		firMade: number;
		girHoles: number;
		girMade: number;
	};
	format: RoundFormat;
	holeCount: number;
	/** Holes every player finished; fewer than `holeCount` for a round
	 *  finished early, whose differential adds expected scores (APP-2061). */
	completedHoles?: number;
	differential: number | null | undefined;
	decimal: (n: number) => string;
	vsPar: (n: number) => string;
	copy: RoundsCopy;
}): RoundTiles {
	const points =
		format === "stableford"
			? { label: copy.points, value: String(owner.points) }
			: null;
	return {
		score: {
			label: copy.score,
			value: owner.scored > 0 ? String(owner.total) : "–",
		},
		toPar: { label: copy.toPar, value: owner.toPar ?? "–" },
		points,
		stats: [
			recap.net !== null && recap.netToPar !== null
				? {
						label: copy.net,
						value: String(recap.net),
						sub: vsPar(recap.netToPar),
					}
				: null,
			points,
			differential != null
				? {
						label: differentialLabel(holeCount, completedHoles, copy),
						value: decimal(differential),
					}
				: null,
			extra.putts !== null
				? { label: copy.putts, value: String(extra.putts) }
				: null,
			extra.firEligible > 0
				? {
						label: copy.fairways,
						value: `${extra.firMade}/${extra.firEligible}`,
					}
				: null,
			extra.girHoles > 0
				? {
						label: copy.greens,
						value: `${extra.girMade}/${extra.girHoles}`,
					}
				: null,
		].filter((tile): tile is RoundTile => Boolean(tile)),
	};
}

/** What the score card at the top of the round detail shows. */
export interface ScoreFigures {
	/** The two figures that lead the screen. */
	figures: [RoundTile, RoundTile];
	/** The holes behind them, when some have no score. */
	partial: { scored: number; holes: number; pickedUp: number } | null;
	/** Everything else, smaller. */
	stats: RoundTile[];
}

export function scoreFigures({
	tiles,
	format,
	scored,
	holes,
	pickedUp,
	copy,
}: {
	tiles: RoundTiles;
	format: RoundFormat;
	/** Holes in the shown total. */
	scored: number;
	holes: number;
	pickedUp: number;
	copy: Pick<RoundsCopy, "teamScore">;
}): ScoreFigures {
	const { score, toPar, points, stats } = tiles;
	const any = scored > 0;
	return {
		figures: points
			? [
					any ? { ...score, sub: toPar.value } : score,
					any ? points : { ...points, value: "–" },
				]
			: [
					format === "scramble" ? { ...score, label: copy.teamScore } : score,
					toPar,
				],
		partial: any && scored < holes ? { scored, holes, pickedUp } : null,
		stats: any ? stats.filter((tile) => tile !== points) : [],
	};
}

/** The stats shown on the share image. */
export function shareCardStats({ stats }: RoundTiles): RoundTile[] {
	return stats.slice(0, SHARE_CARD_STATS);
}

/** Latin letters NFKD does not split into a base letter and an accent. */
const LATIN_LETTERS: Record<string, string> = {
	ß: "ss",
	ø: "o",
	æ: "ae",
	œ: "oe",
	ł: "l",
	đ: "d",
	þ: "th",
	ı: "i",
	ħ: "h",
	ŧ: "t",
	ŋ: "ng",
};

/** Longest course part of a share file name; whole words are kept. */
const SHARE_NAME_COURSE_MAX = 40;

/**
 * `Fairway-<course>-<yyyy-mm-dd>.png` for the share image. The course is an
 * ASCII kebab-case slug (accents dropped, anything else becomes a dash), so the
 * name survives every share target; the date is the round's local calendar day.
 */
export function shareFileName(courseName: string, startedAt: Date): string {
	const words = courseName
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^\x20-\x7e]/g, (c) => LATIN_LETTERS[c] ?? " ")
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
	let course = "";
	for (const word of words) {
		if (!course) {
			course = word.slice(0, SHARE_NAME_COURSE_MAX);
			continue;
		}
		const next = `${course}-${word}`;
		if (next.length > SHARE_NAME_COURSE_MAX) break;
		course = next;
	}
	const pad = (n: number) => String(n).padStart(2, "0");
	const date = `${startedAt.getFullYear()}-${pad(startedAt.getMonth() + 1)}-${pad(startedAt.getDate())}`;
	return `${["Fairway", course, date].filter(Boolean).join("-")}.png`;
}

export function shareMessage({
	courseName,
	detail,
	partial,
	game,
	tiles,
	ninesText,
	marks,
	highlight,
	copy,
}: {
	courseName: string;
	detail: string;
	partial?: string | null;
	/** The game's outcome, when the round was one. */
	game: GameBox | null;
	tiles: RoundTiles;
	ninesText: string | null;
	marks: RoundRecap["marks"];
	/** A personal best the round set, on a line of its own. */
	highlight?: string | null;
	copy: RoundsCopy;
}): string {
	return [
		`⛳ ${courseName}`,
		detail,
		game ? game.title : null,
		game ? game.sub : null,
		highlight ? `🏆 ${highlight}` : null,
		"",
		[tiles.score, tiles.toPar, ...tiles.stats.slice(0, SHARE_HEADLINE_STATS)]
			.map((tile) =>
				[tile.label, tile.value, tile.sub && `(${tile.sub})`]
					.filter(Boolean)
					.join(" "),
			)
			.join(" · "),
		partial ?? null,
		ninesText,
		markCounts(marks, copy.markShort)
			.map(({ label, count }) => `${label} ${count}`)
			.join(" · "),
		tiles.stats
			.slice(SHARE_HEADLINE_STATS)
			.map((tile) => `${tile.label} ${tile.value}`)
			.join(" · ") || null,
		"",
		copy.shareFooter,
	]
		.filter((line) => line !== null)
		.join("\n");
}

/** The results a round has, in order, as they appear on a recap. */
export function markCounts(
	marks: RoundRecap["marks"],
	labels: Messages["rounds"]["markShort"],
) {
	return RESULT_BUCKETS.filter((m) => marks[m] > 0).map((m) => ({
		label: labels[m],
		count: marks[m],
	}));
}
