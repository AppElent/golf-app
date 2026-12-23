import { nl } from "../../../i18n/messages/nl";
import { openRoundBadge, scoreLabel } from "./round-row-model";

describe("scoreLabel", () => {
	it("reads strokes with the score to par", () => {
		expect(scoreLabel({ strokes: 84, vsPar: 12 })).toBe("84 (+12)");
	});
	it("is empty for a round without strokes", () => {
		expect(scoreLabel({ strokes: 0, vsPar: 0 })).toBeUndefined();
	});
});

describe("openRoundBadge (APP-2061)", () => {
	const holes = Array.from({ length: 18 }, () => ({ par: 4 }));
	it("reads the holes scored and the running score", () => {
		const badge = openRoundBadge(
			{
				holes,
				scores: [
					{ holeIndex: 0, playerIndex: 0, strokes: 5 },
					{ holeIndex: 1, playerIndex: 0, strokes: 4 },
					{ holeIndex: 2, playerIndex: 1, strokes: 3 },
				],
			},
			nl,
		);
		expect(badge).toEqual({
			text: "Bezig · 2/18",
			score: "+1",
			spoken: "Bezig, 2 van 18 holes gescoord, +1",
		});
	});
	it("has no score before a stroke", () => {
		expect(openRoundBadge({ holes, scores: [] }, nl)).toMatchObject({
			text: "Bezig · 0/18",
			score: null,
		});
	});
});
