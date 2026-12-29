/**
 * The phone's scorecard editor (APP-2330, designs/courses/phone-scorecard_final.md):
 * how the shared draft and rules from `@fairway/core` read on screen. Pure, so
 * the screen tests and these tests share one model.
 */
import type {
	ScorecardIssue,
	ScorecardIssueParams,
	TeeMarker,
} from "@fairway/core/scorecard";
import { SCORECARD_TEES } from "@fairway/core/scorecard";
import type { HoleDraft, ScorecardDraft } from "@fairway/core/scorecard-draft";
import { fmt, plural } from "../../../i18n";
import type { Messages } from "../../../i18n/messages/en";

type CardCopy = Messages["courses"];
type Locale = "en" | "nl";

/** "5", "5 and 11", "5, 11 and 14", with the locale's "and". */
function andList(numbers: readonly number[], and: string): string {
	return numbers.length < 2
		? numbers.join("")
		: `${numbers.slice(0, -1).join(", ")} ${and} ${numbers.at(-1)}`;
}

/** An issue in the phone's language, from its code and params. */
export function issueText(
	copy: CardCopy,
	locale: Locale,
	issue: Pick<ScorecardIssue, "code" | "params">,
): string {
	const c = copy.cardIssues;
	const p: ScorecardIssueParams = issue.params ?? {};
	const detail = p.detail ?? "name";
	switch (issue.code) {
		case "detailMissing":
			return c.detailMissing[detail];
		case "detailTooLong":
			return fmt(c.detailTooLong, {
				label: c.detailLabel[detail],
				limit: p.limit ?? 81,
			});
		case "holeCount":
			return fmt(c.holeCount, { holes: p.holes ?? 18 });
		case "courseRating":
			return fmt(c.courseRating, { low: p.low ?? 45 });
		case "strokeIndexTwice": {
			const others = p.others ?? [];
			return fmt(plural(locale, others.length, c.strokeIndexTwice), {
				si: p.si ?? "",
				others: andList(others, c.and),
			});
		}
		default:
			return c[issue.code];
	}
}

/** The first issue per field, worded; what each field and row shows. */
export function issuesByField(
	copy: CardCopy,
	locale: Locale,
	issues: readonly ScorecardIssue[],
): Map<string, string> {
	const byField = new Map<string, string>();
	for (const issue of issues) {
		if (byField.has(issue.field)) continue;
		// A server from before issue codes sends only English.
		byField.set(
			issue.field,
			issue.code ? issueText(copy, locale, issue) : issue.message,
		);
	}
	return byField;
}

/** The fields Next and ‹ › walk on a hole: SI, then each tee's length. */
export function holeFields(draft: ScorecardDraft): string[] {
	return ["si", ...draft.tees.map((t) => `length.${t.marker}`)];
}

export function fieldValue(hole: HoleDraft, field: string): string {
	if (field === "si") return hole.strokeIndex;
	const marker = field.slice("length.".length) as TeeMarker;
	return hole.lengths[marker] ?? "";
}

/** The issue key (`hole.7.strokeIndex`) of a hole sheet field. */
export function holeIssueField(number: number, field: string): string {
	return field === "si"
		? `hole.${number}.strokeIndex`
		: `hole.${number}.${field}`;
}

/** Where a hole sheet opens: its first empty field, else SI. */
export function firstEmptyField(draft: ScorecardDraft, number: number): string {
	const hole = draft.holes.find((h) => h.number === number);
	const fields = holeFields(draft);
	if (!hole) return fields[0];
	return fields.find((f) => fieldValue(hole, f).trim() === "") ?? fields[0];
}

export type NextStep =
	| { kind: "field"; field: string }
	| { kind: "hole"; number: number }
	| { kind: "done" };

/**
 * What Next does from a field: the next field of this hole; after the last,
 * the next hole (its first empty field); after the last hole, close.
 */
export function nextStep(
	draft: ScorecardDraft,
	number: number,
	field: string,
): NextStep {
	const fields = holeFields(draft);
	const index = fields.indexOf(field);
	if (index >= 0 && index < fields.length - 1) {
		return { kind: "field", field: fields[index + 1] };
	}
	return number < draft.holes.length
		? { kind: "hole", number: number + 1 }
		: { kind: "done" };
}

/** A hole row's subtitle: its issue, else what is filled in or missing. */
export function holeSubtitle(
	copy: CardCopy,
	hole: HoleDraft,
	issue: string | undefined,
): string {
	if (issue) return issue;
	const par = hole.par.trim();
	const si = hole.strokeIndex.trim();
	if (!par && !si) return copy.cardHoleMissing;
	if (!par) return fmt(copy.cardParMissing, { si });
	if (!si) return fmt(copy.cardSiMissing, { par });
	return fmt(copy.cardHoleRow, { par, si });
}

/** The first issue among a hole's fields, worded. */
export function holeIssue(
	byField: ReadonlyMap<string, string>,
	number: number,
): string | undefined {
	for (const [field, message] of byField) {
		if (field.startsWith(`hole.${number}.`)) return message;
	}
	return undefined;
}

export const TEE_GENDERS = ["men", "women"] as const;
export type TeeGender = (typeof TEE_GENDERS)[number];

/** The draft keys of a tee's rating fields. */
export const TEE_KEYS = {
	men: { cr: "menCr", slope: "menSlope" },
	women: { cr: "womenCr", slope: "womenSlope" },
} as const;

/** A tee row's subtitle: each gender's rating, per line, or its issue. */
export function teeSubtitle(
	copy: CardCopy,
	tee: ScorecardDraft["tees"][number],
	byField: ReadonlyMap<string, string>,
	decimal: (text: string) => string,
): string {
	const own = byField.get(`tee.${tee.marker}`);
	for (const g of TEE_GENDERS) {
		for (const k of ["cr", "slope"] as const) {
			const m = byField.get(`tee.${tee.marker}.${g}.${k}`);
			if (m) return m;
		}
	}
	if (own) return own;
	const lines = TEE_GENDERS.flatMap((g) => {
		const cr = tee[TEE_KEYS[g].cr].trim();
		const slope = tee[TEE_KEYS[g].slope].trim();
		if (!cr && !slope) return [];
		const label = g === "men" ? copy.cardMen : copy.cardWomen;
		return [
			`${label} · ${fmt(copy.cardTeeRating, { cr: decimal(cr), slope })}`,
		];
	});
	return lines.length ? lines.join("\n") : copy.cardTeeUnrated;
}

export function teeName(marker: TeeMarker, locale: Locale): string {
	const tee = SCORECARD_TEES.find((t) => t.marker === marker);
	return tee ? tee[locale] : marker;
}

type ListedCourse = {
	_id: string;
	_creationTime: number;
	name: string;
	club?: string;
	ownerId?: string;
	forkedFrom?: unknown;
	catalogKey?: string;
	retired?: boolean;
};

const norm = (text: string) => text.trim().toLowerCase();

/**
 * After a create whose answer was lost: own scorecard courses with the same
 * club and name that appeared since the screen opened (not among `before`).
 * The caller checks the hole count, which `courses.list` doesn't carry.
 */
export function createdSince<C extends ListedCourse>(
	list: readonly C[],
	before: ReadonlySet<string>,
	details: { club: string; name: string },
): C[] {
	return list.filter(
		(c) =>
			c.ownerId !== undefined &&
			c.forkedFrom === undefined &&
			c.catalogKey === undefined &&
			!c.retired &&
			!before.has(c._id) &&
			norm(c.club ?? "") === norm(details.club) &&
			norm(c.name) === norm(details.name),
	);
}

/** The new-course form, as typed. */
export type CourseDetails = {
	club: string;
	name: string;
	city: string;
	holeCount: 9 | 18;
	suggest: boolean;
};

export function detailsDirty(
	details: CourseDetails,
	initialClub: string,
): boolean {
	return (
		details.club !== initialClub ||
		details.name !== "" ||
		details.city !== "" ||
		details.holeCount !== 18 ||
		!details.suggest
	);
}
