/**
 * A course typed in from a club's scorecard (APP-1251): its tees, holes and the
 * rules a card must meet. The web form and Convex check the same rules, so a
 * card the form accepts is never refused on save. An incomplete card may be
 * saved; a value outside the rules may not.
 * Design: designs/courses/scorecard-course_final.md.
 */

/** The longest club, course name or city, after trimming. */
export const MAX_COURSE_TEXT = 80;

/** How many scorecard courses one golfer may keep (deleted ones excluded). */
export const MAX_SCORECARD_COURSES = 50;

/** The tee colours a card can have, in card order, with the catalog's hex. */
export const SCORECARD_TEES = [
	{ marker: "white", color: "#ffffff", nl: "Wit", en: "White" },
	{ marker: "yellow", color: "#f2c94c", nl: "Geel", en: "Yellow" },
	{ marker: "blue", color: "#2f6fd6", nl: "Blauw", en: "Blue" },
	{ marker: "red", color: "#d64545", nl: "Rood", en: "Red" },
	{ marker: "orange", color: "#f2994a", nl: "Oranje", en: "Orange" },
] as const;

export type TeeMarker = (typeof SCORECARD_TEES)[number]["marker"];
export type Gender = "men" | "women";

/** The catalog names tees in Dutch: "Geel · heren", "Rood · dames". */
const GENDER_NAME: Record<Gender, string> = { men: "heren", women: "dames" };

export type Rating = { courseRating: number; slopeRating: number };

export type ScorecardTee = {
	marker: TeeMarker;
	men?: Rating;
	women?: Rating;
};

export type ScorecardHole = {
	number: number;
	par?: number;
	strokeIndex?: number;
	/** Metres per tee marker. */
	lengths: Partial<Record<TeeMarker, number>>;
};

export type Scorecard = {
	name: string;
	club: string;
	city: string;
	tees: ScorecardTee[];
	holes: ScorecardHole[];
};

/** Which rule a card breaks; each client words it in its own language. */
export type ScorecardIssueCode =
	| "detailMissing"
	| "detailTooLong"
	| "holeCount"
	| "holeNumbers"
	| "teeTwice"
	| "teeUnrated"
	| "courseRating"
	| "slope"
	| "par"
	| "length"
	| "lengthNoTee"
	| "strokeIndexRange"
	| "strokeIndexTwice";

export type ScorecardIssueParams = {
	/** detailMissing, detailTooLong: which text field. */
	detail?: "club" | "name" | "city";
	/** detailTooLong: the shortest length refused. */
	limit?: number;
	/** holeCount: how many holes the card has. */
	holes?: number;
	/** courseRating: the lowest rating taken. */
	low?: number;
	/** strokeIndexTwice: the stroke index used more than once. */
	si?: number;
	/** strokeIndexTwice: the other holes with that stroke index. */
	others?: number[];
};

/**
 * One rule a card breaks, at the field the form marks. `message` is the
 * English text (the web's); the phone words `code` and `params` itself.
 * Issues that share a `group` are one thing to fix (a stroke index used on
 * several holes is marked on each of them).
 */
export type ScorecardIssue = {
	field: string;
	code: ScorecardIssueCode;
	params?: ScorecardIssueParams;
	group?: string;
	message: string;
};

const DETAIL_LABEL = { club: "club", name: "course name", city: "city" };

/** "5", "5 and 11", "5, 11 and 14". */
function andList(numbers: readonly number[]): string {
	return numbers.length < 2
		? numbers.join("")
		: `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}

/** The English text of an issue, as the web shows it. */
export function scorecardIssueText(
	code: ScorecardIssueCode,
	params: ScorecardIssueParams = {},
): string {
	switch (code) {
		case "detailMissing":
			return `Enter the ${DETAIL_LABEL[params.detail ?? "name"]}.`;
		case "detailTooLong":
			return `Keep the ${DETAIL_LABEL[params.detail ?? "name"]} under ${params.limit ?? MAX_COURSE_TEXT + 1} characters.`;
		case "holeCount":
			return `The card has ${params.holes} holes.`;
		case "holeNumbers":
			return "Holes are numbered from 1.";
		case "teeTwice":
			return "Each tee colour once.";
		case "teeUnrated":
			return "Rate the tee for men, women or both.";
		case "courseRating":
			return `Course rating is between ${params.low ?? 45} and 90, with one decimal.`;
		case "slope":
			return "Slope is between 55 and 155.";
		case "par":
			return "Par is between 3 and 6.";
		case "length":
			return "Length is in whole metres, up to 999.";
		case "lengthNoTee":
			return "Length for a tee the card does not have.";
		case "strokeIndexRange":
			return "Stroke index is between 1 and 18.";
		case "strokeIndexTwice": {
			const others = params.others ?? [];
			return `SI ${params.si} is on hole${others.length > 1 ? "s" : ""} ${andList(others)} too. Use each number once.`;
		}
	}
}

function issue(
	field: string,
	code: ScorecardIssueCode,
	params?: ScorecardIssueParams,
	group?: string,
): ScorecardIssue {
	return {
		field,
		code,
		...(params ? { params } : {}),
		...(group ? { group } : {}),
		message: scorecardIssueText(code, params),
	};
}

/** How many things there are to fix: issues of one group count once. */
export function issueCount(issues: ReadonlyArray<ScorecardIssue>): number {
	const groups = new Set<string>();
	let count = 0;
	for (const i of issues) {
		if (i.group === undefined) count++;
		else if (!groups.has(i.group)) {
			groups.add(i.group);
			count++;
		}
	}
	return count;
}

export function isTeeMarker(value: string | undefined): value is TeeMarker {
	return SCORECARD_TEES.some((t) => t.marker === value);
}

export function teeColor(marker: TeeMarker): string {
	return SCORECARD_TEES.find((t) => t.marker === marker)?.color ?? "#ffffff";
}

/** The stored tee row's name, like the catalog's. */
export function teeRowName(marker: TeeMarker, gender: Gender): string {
	const tee = SCORECARD_TEES.find((t) => t.marker === marker);
	return `${tee?.nl ?? marker} · ${GENDER_NAME[gender]}`;
}

/** The gender a stored tee row's name ends in. */
export function teeRowGender(name: string): Gender | null {
	if (name.endsWith(` · ${GENDER_NAME.men}`)) return "men";
	if (name.endsWith(` · ${GENDER_NAME.women}`)) return "women";
	return null;
}

/** Stored tee rows back into the card's tees, in card order. */
export function teesFromRows(
	rows: ReadonlyArray<{
		name: string;
		marker?: string;
		courseRating: number;
		slopeRating: number;
	}>,
): ScorecardTee[] {
	const tees: ScorecardTee[] = [];
	for (const { marker } of SCORECARD_TEES) {
		const tee: ScorecardTee = { marker };
		for (const row of rows) {
			const gender = teeRowGender(row.name);
			if (row.marker !== marker || !gender) continue;
			tee[gender] = {
				courseRating: row.courseRating,
				slopeRating: row.slopeRating,
			};
		}
		if (tee.men || tee.women) tees.push(tee);
	}
	return tees;
}

/** The text fields of a new course, or of a card's details. */
export function detailIssues(fields: {
	name: string;
	club: string;
	city: string;
}): ScorecardIssue[] {
	const issues: ScorecardIssue[] = [];
	for (const field of ["club", "name", "city"] as const) {
		const value = fields[field].trim();
		if (value === "")
			issues.push(issue(field, "detailMissing", { detail: field }));
		else if (value.length > MAX_COURSE_TEXT) {
			issues.push(
				issue(field, "detailTooLong", {
					detail: field,
					limit: MAX_COURSE_TEXT + 1,
				}),
			);
		}
	}
	return issues;
}

const isInt = (n: number) => Number.isInteger(n);

/** Slope: an integer from 55 to 155 (WHS). */
export function slopeIssue(slope: number): string | null {
	return isInt(slope) && slope >= 55 && slope <= 155
		? null
		: scorecardIssueText("slope");
}

/**
 * Course rating: 45 to 90 for 18 holes. A 9-hole course also takes 20 to 45,
 * for cards that print the 9-hole rating (`ratedHoles` tells them apart).
 */
export function courseRatingIssue(
	rating: number,
	holeCount: number,
): string | null {
	const low = holeCount === 9 ? 20 : 45;
	const ok =
		Number.isFinite(rating) &&
		rating >= low &&
		rating <= 90 &&
		Math.round(rating * 10) === rating * 10;
	if (ok) return null;
	return scorecardIssueText("courseRating", { low });
}

export function parIssue(par: number): string | null {
	return isInt(par) && par >= 3 && par <= 6 ? null : scorecardIssueText("par");
}

export function lengthIssue(meters: number): string | null {
	return isInt(meters) && meters >= 1 && meters <= 999
		? null
		: scorecardIssueText("length");
}

/**
 * Stroke index: each number once. 18 holes use 1–18. 9-hole cards often print
 * odd or even numbers up to 18, so a 9-hole card takes any of 1–18.
 */
export function strokeIndexIssues(
	holes: ReadonlyArray<Pick<ScorecardHole, "number" | "strokeIndex">>,
): ScorecardIssue[] {
	const issues: ScorecardIssue[] = [];
	const byIndex = new Map<number, number[]>();
	for (const hole of holes) {
		const si = hole.strokeIndex;
		if (si === undefined) continue;
		if (!isInt(si) || si < 1 || si > 18) {
			issues.push(issue(`hole.${hole.number}.strokeIndex`, "strokeIndexRange"));
			continue;
		}
		byIndex.set(si, [...(byIndex.get(si) ?? []), hole.number]);
	}
	// Every hole with a used-twice index is marked and names the others;
	// together they are one thing to fix.
	for (const [si, numbers] of byIndex) {
		if (numbers.length < 2) continue;
		for (const n of numbers) {
			issues.push(
				issue(
					`hole.${n}.strokeIndex`,
					"strokeIndexTwice",
					{ si, others: numbers.filter((o) => o !== n) },
					`strokeIndex.${si}`,
				),
			);
		}
	}
	return issues;
}

/** Every rule the card breaks; empty when it may be saved. */
export function scorecardIssues(
	card: Scorecard,
	holeCount: number,
): ScorecardIssue[] {
	const issues = detailIssues(card);
	if (card.holes.length !== holeCount) {
		issues.push(issue("holes", "holeCount", { holes: holeCount }));
	}
	const numbers = card.holes.map((h) => h.number).sort((a, b) => a - b);
	if (numbers.some((n, i) => n !== i + 1)) {
		issues.push(issue("holes", "holeNumbers"));
	}
	const markers = new Set<string>();
	for (const tee of card.tees) {
		if (!isTeeMarker(tee.marker) || markers.has(tee.marker)) {
			issues.push(issue(`tee.${tee.marker}`, "teeTwice"));
		}
		markers.add(tee.marker);
		if (!tee.men && !tee.women) {
			issues.push(issue(`tee.${tee.marker}`, "teeUnrated"));
		}
		for (const gender of ["men", "women"] as const) {
			const rating = tee[gender];
			if (!rating) continue;
			if (courseRatingIssue(rating.courseRating, holeCount)) {
				issues.push(
					issue(`tee.${tee.marker}.${gender}.cr`, "courseRating", {
						low: holeCount === 9 ? 20 : 45,
					}),
				);
			}
			if (slopeIssue(rating.slopeRating)) {
				issues.push(issue(`tee.${tee.marker}.${gender}.slope`, "slope"));
			}
		}
	}
	for (const hole of card.holes) {
		if (hole.par !== undefined) {
			if (parIssue(hole.par))
				issues.push(issue(`hole.${hole.number}.par`, "par"));
		}
		for (const [marker, meters] of Object.entries(hole.lengths)) {
			if (meters === undefined) continue;
			const field = `hole.${hole.number}.length.${marker}`;
			if (!markers.has(marker)) issues.push(issue(field, "lengthNoTee"));
			else if (lengthIssue(meters)) issues.push(issue(field, "length"));
		}
	}
	issues.push(...strokeIndexIssues(card.holes));
	return issues;
}

/** How far the card is: holes with par and stroke index, out of all. */
export function scorecardProgress(card: Pick<Scorecard, "holes" | "tees">): {
	filled: number;
	total: number;
	complete: boolean;
} {
	const filled = card.holes.filter(
		(h) => h.par !== undefined && h.strokeIndex !== undefined,
	).length;
	const total = card.holes.length;
	return {
		filled,
		total,
		complete: total > 0 && filled === total && card.tees.length > 0,
	};
}

/**
 * A course a golfer typed in: their own, and neither a copy of a catalog
 * course nor a catalog course itself. Derived, never stored.
 */
export function isScorecardCourse(course: {
	ownerId?: string;
	forkedFrom?: unknown;
	catalogKey?: string;
}): boolean {
	return (
		course.ownerId !== undefined &&
		course.forkedFrom === undefined &&
		course.catalogKey === undefined
	);
}

/** Words that say "golf club" rather than which one. */
const FILLER = new Set([
	"golf",
	"golfclub",
	"golfbaan",
	"golfpark",
	"golfcentrum",
	"golfresort",
	"club",
	"country",
	"de",
	"het",
	"en",
	"and",
	"the",
	"gc",
	"g&cc",
	"&",
]);

/** A club's distinctive words: no case, accents or filler words. */
export function clubWords(club: string): string[] {
	return club
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.split(/[^a-z0-9&]+/)
		.filter((w) => w !== "" && !FILLER.has(w));
}

/**
 * Whether two club names name the same club: one's distinctive words are all
 * in the other's ("Golfclub Welderen" and "Golfbaan Landgoed Welderen"). Used
 * only to offer a switch the golfer confirms, so a near miss costs little.
 */
export function sameClub(a: string, b: string): boolean {
	const [x, y] = [clubWords(a), clubWords(b)];
	if (x.length === 0 || y.length === 0) return false;
	const [short, long] = x.length <= y.length ? [x, y] : [y, x];
	return short.every((w) => long.includes(w));
}
