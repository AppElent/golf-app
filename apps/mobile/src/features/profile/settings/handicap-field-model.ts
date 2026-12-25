/**
 * The shared handicap field's text (APP-1247). The decimal pad has no "+", so
 * the field keeps the sign as a separate Plus choice and the digits as its
 * text; together they make the text `parseHandicapIndex` reads ("+1,2").
 */

export interface HandicapFieldText {
	/** A plus handicap, stored negative. */
	plus: boolean;
	/** What the golfer typed, without a sign. */
	digits: string;
}

/** Split a stored or typed text: a leading "+" or "−" means plus. */
export function splitHandicapText(text: string): HandicapFieldText {
	const trimmed = text.trim();
	const signed = /^[+\-−]/.test(trimmed);
	return {
		plus: signed,
		digits: signed ? trimmed.slice(1).trimStart() : trimmed,
	};
}

/** The text `parseHandicapIndex` reads: "+" before the digits for plus. */
export function joinHandicapText({ plus, digits }: HandicapFieldText): string {
	const trimmed = digits.trim();
	return plus && trimmed !== "" ? `+${trimmed}` : trimmed;
}

/**
 * The field's next state after typing. A sign typed or pasted into the text
 * turns Plus on; anything else keeps the current choice.
 */
export function typeHandicapText(
	current: HandicapFieldText,
	typed: string,
): HandicapFieldText {
	const next = splitHandicapText(typed);
	return { plus: next.plus || current.plus, digits: next.digits };
}
