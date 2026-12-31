import {
	type Rating,
	SCORECARD_TEES,
	type Scorecard,
	type ScorecardHole,
	type ScorecardIssue,
	type ScorecardTee,
	scorecardIssues,
	scorecardProgress,
	type TeeMarker,
	teesFromRows,
} from "./scorecard";

export { issueCount } from "./scorecard";

/**
 * A scorecard editor's draft: every field as typed, so a half-typed number
 * stays on screen. `toScorecard` turns it into the card Convex saves; the
 * same rules (`scorecardIssues`) run on both sides. Shared by the web editor
 * and the phone's (APP-2330), so both parse a typed number the same way:
 * comma or point as the decimal separator, empty as not filled in.
 */
export type TeeDraft = {
	marker: TeeMarker;
	menCr: string;
	menSlope: string;
	womenCr: string;
	womenSlope: string;
};

export type HoleDraft = {
	number: number;
	par: string;
	strokeIndex: string;
	lengths: Partial<Record<TeeMarker, string>>;
};

export type ScorecardDraft = {
	name: string;
	club: string;
	city: string;
	tees: TeeDraft[];
	holes: HoleDraft[];
};

const text = (n: number | undefined) => (n === undefined ? "" : String(n));

/** The draft of a stored course, as `courses.get` returns it. */
export function draftFromCourse(data: {
	course: { name: string; club?: string; city?: string };
	tees: ReadonlyArray<{
		name: string;
		marker?: string;
		courseRating: number;
		slopeRating: number;
	}>;
	holes: ReadonlyArray<{
		number: number;
		par?: number;
		strokeIndex?: number;
		lengths?: Record<string, number>;
	}>;
}): ScorecardDraft {
	return {
		name: data.course.name,
		club: data.course.club ?? "",
		city: data.course.city ?? "",
		tees: teesFromRows(data.tees).map((tee) => ({
			marker: tee.marker,
			menCr: text(tee.men?.courseRating),
			menSlope: text(tee.men?.slopeRating),
			womenCr: text(tee.women?.courseRating),
			womenSlope: text(tee.women?.slopeRating),
		})),
		holes: data.holes.map((hole) => ({
			number: hole.number,
			par: text(hole.par),
			strokeIndex: text(hole.strokeIndex),
			lengths: Object.fromEntries(
				Object.entries(hole.lengths ?? {}).map(([m, v]) => [m, String(v)]),
			),
		})),
	};
}

/** Empty is no value; anything else that is not a number fails its rule. */
function number(value: string): number | undefined {
	const trimmed = value.trim().replace(",", ".");
	return trimmed === "" ? undefined : Number(trimmed);
}

function rating(cr: string, slope: string): Rating | undefined {
	if (cr.trim() === "" && slope.trim() === "") return undefined;
	return {
		courseRating: number(cr) ?? Number.NaN,
		slopeRating: number(slope) ?? Number.NaN,
	};
}

export function toScorecard(draft: ScorecardDraft): Scorecard {
	const markers = new Set(draft.tees.map((t) => t.marker));
	return {
		name: draft.name,
		club: draft.club,
		city: draft.city,
		tees: draft.tees.map((tee) => {
			const card: ScorecardTee = { marker: tee.marker };
			const men = rating(tee.menCr, tee.menSlope);
			const women = rating(tee.womenCr, tee.womenSlope);
			if (men) card.men = men;
			if (women) card.women = women;
			return card;
		}),
		holes: draft.holes.map((hole) => {
			const card: ScorecardHole = { number: hole.number, lengths: {} };
			const par = number(hole.par);
			const si = number(hole.strokeIndex);
			if (par !== undefined) card.par = par;
			if (si !== undefined) card.strokeIndex = si;
			for (const [marker, value] of Object.entries(hole.lengths)) {
				const meters = number(value ?? "");
				if (meters !== undefined && markers.has(marker as TeeMarker)) {
					card.lengths[marker as TeeMarker] = meters;
				}
			}
			return card;
		}),
	};
}

export type DraftCheck = {
	card: Scorecard;
	issues: ScorecardIssue[];
	/** The first message per field. */
	byField: Map<string, string>;
	progress: { filled: number; total: number; complete: boolean };
};

export function checkDraft(draft: ScorecardDraft): DraftCheck {
	const card = toScorecard(draft);
	const issues = scorecardIssues(card, draft.holes.length);
	const byField = new Map<string, string>();
	for (const issue of issues) {
		if (!byField.has(issue.field)) byField.set(issue.field, issue.message);
	}
	return { card, issues, byField, progress: scorecardProgress(card) };
}

/** The tee colours not on the card yet, in card order. */
export function freeMarkers(draft: ScorecardDraft): TeeMarker[] {
	const used = new Set(draft.tees.map((t) => t.marker));
	return SCORECARD_TEES.map((t) => t.marker).filter((m) => !used.has(m));
}

export function addTee(
	draft: ScorecardDraft,
	marker: TeeMarker,
): ScorecardDraft {
	if (draft.tees.some((t) => t.marker === marker)) return draft;
	const order = SCORECARD_TEES.map((t) => t.marker);
	const tees = [
		...draft.tees,
		{ marker, menCr: "", menSlope: "", womenCr: "", womenSlope: "" },
	].sort((a, b) => order.indexOf(a.marker) - order.indexOf(b.marker));
	return { ...draft, tees };
}

/** Removing a tee also drops its lengths, which the card no longer has. */
export function removeTee(
	draft: ScorecardDraft,
	marker: TeeMarker,
): ScorecardDraft {
	return {
		...draft,
		tees: draft.tees.filter((t) => t.marker !== marker),
		holes: draft.holes.map((hole) => {
			const { [marker]: _, ...lengths } = hole.lengths;
			return { ...hole, lengths };
		}),
	};
}

/** Whether two drafts would save the same card; what Save and the leave
 *  guard compare. Typing a value and clearing it again changes nothing. */
export function sameDraft(a: ScorecardDraft, b: ScorecardDraft): boolean {
	const key = (d: ScorecardDraft) =>
		JSON.stringify(toScorecard(d), (_, v) =>
			typeof v === "number" && Number.isNaN(v) ? "NaN" : v,
		);
	return key(a) === key(b);
}

/** How many holes have a length for this tee: what removing it loses. */
export function teeLengthCount(
	draft: ScorecardDraft,
	marker: TeeMarker,
): number {
	return draft.holes.filter((h) => (h.lengths[marker] ?? "").trim() !== "")
		.length;
}

/** The first hole without par or stroke index, if any. */
export function firstMissingHole(draft: ScorecardDraft): number | null {
	const card = toScorecard(draft);
	const hole = card.holes.find(
		(h) => h.par === undefined || h.strokeIndex === undefined,
	);
	return hole?.number ?? null;
}
