import { roundPlayingHandicap } from "./handicap";
import { stablefordPoints, strokesPerHole } from "./scoring";

/**
 * Live scoring for competitions (APP-1731): the join code, the scorer's hole
 * results and the leaderboard. Shared by Convex (which checks every write),
 * the public web pages and the organiser's screens in the app. Standings are
 * always derived from the flights, never stored.
 */

/** Digits and capitals without 0, 1, I and O, which read alike: 32 symbols. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_LENGTH = 6;
export const NAME_MAX = 60;
export const PLAYER_NAME_MAX = 40;
export const MAX_FLIGHTS = 36;
export const MAX_PLAYERS = 4;
/** The highest stroke count a hole accepts; more is a typo. */
export const MAX_STROKES = 20;

export type CompetitionFormat = "stableford" | "stroke";
export type CompetitionScoring = "net" | "gross";

/** Strokes, `"nr"` (picked up) or `null` (not played yet). */
export type HoleResult = number | "nr" | null;

export interface CompetitionHole {
	ref: string;
	par: number;
	strokeIndex: number;
}

export interface CompetitionTee {
	name: string;
	courseRating: number;
	slopeRating: number;
}

/** A code from random bytes, one symbol per byte (256 is a multiple of 32). */
export function codeFromBytes(bytes: ArrayLike<number>): string {
	let code = "";
	for (let i = 0; i < CODE_LENGTH; i++) {
		code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
	}
	return code;
}

/**
 * A typed or scanned code in its stored form, or null when it cannot be one.
 * Accepts lower case, spaces and dashes ("k7m 4qp"), and the letters people
 * type for the digits we left out (O for 0 is not a code, so it fails).
 */
export function normalizeCode(text: string): string | null {
	const code = text.toUpperCase().replace(/[\s-]/g, "");
	if (code.length !== CODE_LENGTH) return null;
	for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null;
	return code;
}

/** "K7M 4QP": two groups of three, easier to read aloud. */
export function formatCode(code: string): string {
	return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** 128 bits as 32 hex characters: the flight's write key. */
export function keyFromBytes(bytes: ArrayLike<number>): string {
	let key = "";
	for (let i = 0; i < 16; i++) key += bytes[i].toString(16).padStart(2, "0");
	return key;
}

export function isValidKey(key: string): boolean {
	return /^[0-9a-f]{32}$/.test(key);
}

/** A whole hole result a scorer may save. */
export function isValidResult(result: HoleResult): boolean {
	if (result === null || result === "nr") return true;
	return Number.isInteger(result) && result >= 1 && result <= MAX_STROKES;
}

/** Trimmed text with inner whitespace collapsed. */
export function cleanName(text: string): string {
	return text.trim().replace(/\s+/g, " ");
}

/** The path of a competition's public pages. */
export function livePath(code: string): string {
	return `/live/${code}`;
}

/**
 * The scorer's link for one flight. The key sits in the fragment, which a
 * browser never sends, so it stays out of every server log.
 */
export function scoreLink(origin: string, code: string, key: string): string {
	return `${origin}${livePath(code)}/score#key=${key}`;
}

/** The key from a scorer link's fragment ("#key=…"), if it holds one. */
export function keyFromFragment(hash: string): string | null {
	const match = /(?:^#?|&)key=([0-9a-f]{32})(?:&|$)/.exec(hash);
	return match ? match[1] : null;
}

/**
 * A player's playing handicap on their tee over the competition's holes, or
 * undefined without an index (they play off scratch, gross).
 */
export function competitionPlayingHandicap(
	handicapIndex: number | undefined,
	tee: CompetitionTee,
	holes: ReadonlyArray<CompetitionHole>,
): number | undefined {
	if (handicapIndex === undefined) return undefined;
	const par = holes.reduce((sum, h) => sum + h.par, 0);
	return roundPlayingHandicap(handicapIndex, tee, par, holes.length);
}

export interface PlayerScoreInput {
	playingHandicap?: number;
	results: ReadonlyArray<HoleResult>;
}

/** Per-hole value a standing and its countback add up. */
interface HoleValue {
	/** Stableford points, or strokes over par (net when the scoring is net). */
	value: number;
	played: boolean;
}

/**
 * One hole's value for a player. Stableford: points, a pick-up scores 0.
 * Strokeplay: strokes against (net) par; a pick-up counts as net double
 * bogey, the most WHS counts on a hole, so a player who picks up stays on the
 * board instead of dropping out.
 */
function holeValue(
	format: CompetitionFormat,
	hole: CompetitionHole,
	result: HoleResult,
	received: number,
): HoleValue {
	if (result === null) return { value: 0, played: false };
	if (format === "stableford") {
		return {
			value: result === "nr" ? 0 : stablefordPoints(hole, result, received),
			played: true,
		};
	}
	const strokes = result === "nr" ? hole.par + 2 + received : result;
	return { value: strokes - hole.par - received, played: true };
}

export interface PlayerStanding {
	/** Holes with a result, picked up included. */
	thru: number;
	/**
	 * The score against handicap: Stableford points minus 2 per hole played
	 * (higher is better), or strokes to (net) par (lower is better). Flights on
	 * different holes compare fairly by it, and at the end it orders exactly as
	 * the total does.
	 */
	relative: number;
	/** Stableford points so far; for strokeplay, strokes so far. */
	total: number;
	/** Countback over the last 9, 6, 3 and 1 holes of the card. */
	countback: number[];
}

/** The countback segments for a card: last 9, 6, 3 and 1, shorter than the card. */
export function countbackSegments(holeCount: number): number[] {
	return [9, 6, 3, 1].filter((n) => n < holeCount);
}

export function playerStanding(
	format: CompetitionFormat,
	scoring: CompetitionScoring,
	holes: ReadonlyArray<CompetitionHole>,
	player: PlayerScoreInput,
): PlayerStanding {
	const handicap = scoring === "net" ? (player.playingHandicap ?? 0) : 0;
	const received = strokesPerHole(holes, handicap);
	const values = holes.map((hole, i) =>
		holeValue(format, hole, player.results[i] ?? null, received[i]),
	);
	const thru = values.filter((v) => v.played).length;
	const sum = (from: number) =>
		values.slice(from).reduce((s, v) => s + v.value, 0);
	const points = sum(0);
	let total = points;
	if (format === "stroke") {
		total = holes.reduce((s, hole, i) => {
			const r = player.results[i] ?? null;
			if (r === null) return s;
			return s + (r === "nr" ? hole.par + 2 + received[i] : r);
		}, 0);
	}
	return {
		thru,
		relative: format === "stableford" ? points - 2 * thru : points,
		total,
		countback: countbackSegments(holes.length).map((n) =>
			sum(holes.length - n),
		),
	};
}

export interface RankedEntry<T> {
	entry: T;
	standing: PlayerStanding;
	/** 1-based position, shared by ties; null before the first hole. */
	position: number | null;
	tied: boolean;
}

/**
 * Order players for the leaderboard. Players who have not started go last,
 * without a position. The rest sort by their score against handicap. Two
 * players level on score split by countback when every player on that score
 * has finished; otherwise a level score is a shared position ("T3").
 */
export function rankStandings<T>(
	format: CompetitionFormat,
	holeCount: number,
	entries: ReadonlyArray<{ entry: T; standing: PlayerStanding }>,
): RankedEntry<T>[] {
	const better = format === "stableford" ? -1 : 1;
	const done = (s: PlayerStanding) => s.thru === holeCount;
	// Countback splits a level score only when everyone on it has finished, so
	// the order never depends on who registered first.
	const allDone = new Map<number, boolean>();
	for (const { standing: s } of entries) {
		if (s.thru === 0) continue;
		allDone.set(s.relative, (allDone.get(s.relative) ?? true) && done(s));
	}
	// Negative when `a` ranks above `b`.
	const compare = (a: PlayerStanding, b: PlayerStanding): number => {
		const unstarted = Number(a.thru === 0) - Number(b.thru === 0);
		if (unstarted !== 0 || a.thru === 0) return unstarted;
		if (a.relative !== b.relative) return better * (a.relative - b.relative);
		if (allDone.get(a.relative)) {
			for (let i = 0; i < a.countback.length; i++) {
				const diff = a.countback[i] - b.countback[i];
				if (diff !== 0) return better * diff;
			}
		}
		return 0;
	};
	const sorted = entries
		.map((e, i) => ({ ...e, i }))
		.sort((a, b) => compare(a.standing, b.standing) || a.i - b.i);
	const ranked: RankedEntry<T>[] = [];
	sorted.forEach((e, idx) => {
		if (e.standing.thru === 0) {
			ranked.push({
				entry: e.entry,
				standing: e.standing,
				position: null,
				tied: false,
			});
			return;
		}
		const prev = idx > 0 ? sorted[idx - 1] : undefined;
		const same =
			prev !== undefined &&
			prev.standing.thru > 0 &&
			compare(prev.standing, e.standing) === 0;
		const position = same ? (ranked[idx - 1].position as number) : idx + 1;
		ranked.push({
			entry: e.entry,
			standing: e.standing,
			position,
			tied: false,
		});
	});
	for (const r of ranked) {
		if (r.position === null) continue;
		r.tied = ranked.filter((o) => o.position === r.position).length > 1;
	}
	return ranked;
}

/** "T3", "3" or "–" for the position column. */
export function formatPosition(r: {
	position: number | null;
	tied: boolean;
}): string {
	if (r.position === null) return "–";
	return `${r.tied ? "T" : ""}${r.position}`;
}

/**
 * The hole a flight plays next, in its own order from its start hole: the
 * first one without a result for every player, or the start hole when all
 * are in.
 */
export function nextHoleIndex(
	startHoleIndex: number,
	holeCount: number,
	players: ReadonlyArray<{ results: ReadonlyArray<HoleResult> }>,
): number {
	for (let step = 0; step < holeCount; step++) {
		const i = (startHoleIndex + step) % holeCount;
		if (players.some((p) => (p.results[i] ?? null) === null)) return i;
	}
	return startHoleIndex;
}

/** Holes in a flight's play order, starting at its start hole (shotgun). */
export function playOrder(startHoleIndex: number, holeCount: number): number[] {
	return Array.from(
		{ length: holeCount },
		(_, s) => (startHoleIndex + s) % holeCount,
	);
}

/**
 * One player's result on a hole, as an editor means it. `ifEmpty` is a
 * value the editor only accepted (par shown on an empty hole): it fills the
 * hole but never replaces a result someone else entered.
 */
export interface HoleChange {
	player: number;
	result: HoleResult;
	ifEmpty?: boolean;
}

/**
 * A hole's results after `changes`, applied to what is saved now. Convex
 * applies them when the save arrives, so a save sent offline, or retried,
 * keeps what someone else entered meanwhile for the other players.
 */
export function applyHoleChanges(
	current: ReadonlyArray<HoleResult>,
	changes: ReadonlyArray<HoleChange>,
): HoleResult[] {
	const next = current.map((r) => r ?? null);
	for (const c of changes) {
		if (c.ifEmpty && next[c.player] !== null) continue;
		next[c.player] = c.result;
	}
	return next;
}

/** Whether `changes` fit a flight of `players`: each player once, in range,
 *  with a valid result. */
export function validHoleChanges(
	changes: ReadonlyArray<HoleChange>,
	players: number,
): boolean {
	const seen = new Set<number>();
	for (const c of changes) {
		if (!Number.isInteger(c.player) || c.player < 0 || c.player >= players)
			return false;
		if (seen.has(c.player) || !isValidResult(c.result)) return false;
		seen.add(c.player);
	}
	return true;
}

/** A real calendar day as YYYY-MM-DD. */
export function isValidDay(date: string): boolean {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (!m) return false;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const day = new Date(Date.UTC(y, mo - 1, d));
	return (
		day.getUTCFullYear() === y &&
		day.getUTCMonth() === mo - 1 &&
		day.getUTCDate() === d
	);
}
