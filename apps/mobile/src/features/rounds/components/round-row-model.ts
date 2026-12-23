import {
	type HoleScore,
	OWNER_INDEX,
	playedHoles,
	playerStrokes,
	type RoundFormat,
} from "@fairway/core/round";
import { countsForPlayer } from "@fairway/core/round-formats";
import { formatVsPar, vsPar } from "@fairway/core/scoring";
import { fmt } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";

/** A team round's score is not one player's, so its row names the format. */
export function teamRoundName(
	{ format }: { format: RoundFormat },
	t: Pick<Messages, "setup">,
): string | null {
	return countsForPlayer(format) ? null : t.setup.formats[format].title;
}

/** "84 (+12)"; undefined for a round with no strokes recorded. */
export function scoreLabel(owner: {
	strokes: number;
	vsPar: number;
}): string | undefined {
	return owner.strokes > 0
		? `${owner.strokes} (${formatVsPar(owner.vsPar)})`
		: undefined;
}

/**
 * The badge of an open round on Rounds and Home (APP-2061): "In progress ·
 * 2/18" with the owner's running score, null before a stroke.
 */
export function openRoundBadge(
	{
		holes,
		scores,
	}: { holes: readonly { par: number }[]; scores: readonly HoleScore[] },
	t: Pick<Messages, "rounds">,
): { text: string; score: string | null; spoken: string } {
	const counts = {
		n: playedHoles(holes.length, scores).length,
		total: holes.length,
	};
	const strokes = playerStrokes(holes.length, scores, OWNER_INDEX);
	const score = strokes.some((s) => s !== null)
		? formatVsPar(vsPar(holes, strokes))
		: null;
	return {
		text: fmt(t.rounds.openBadge, counts),
		score,
		spoken: [fmt(t.rounds.openBadgeSpoken, counts), score]
			.filter(Boolean)
			.join(", "),
	};
}
