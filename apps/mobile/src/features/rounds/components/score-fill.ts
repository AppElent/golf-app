import type { FillStep } from "@fairway/core/scoring";
import type { Tokens } from "../../../theme";

interface ScoreFill {
	fill: keyof Tokens;
	/** The number on the fill. */
	ink: keyof Tokens;
	/** A circle is under par, a square over par: the card reads without colour. */
	round: boolean;
}

/** How a scorecard draws a result, in the grid and beside the result counts. */
export const SCORE_FILLS: Record<FillStep, ScoreFill | null> = {
	eagle: { fill: "eagleFill", ink: "onEagleFill", round: true },
	birdie: { fill: "birdieFill", ink: "onBirdieFill", round: true },
	par: null,
	bogey: { fill: "bogeyFill", ink: "onBogeyFill", round: false },
	double: { fill: "doubleFill", ink: "onDoubleFill", round: false },
	triple: { fill: "tripleFill", ink: "onTripleFill", round: false },
};
