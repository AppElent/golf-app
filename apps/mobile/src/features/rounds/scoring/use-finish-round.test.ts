import { en } from "../../../i18n/messages/en";
import { canFinish, finishLabel, finishQuestion } from "./use-finish-round";

jest.mock("convex/react", () => ({ useMutation: jest.fn() }));
jest.mock("expo-router", () => ({ useRouter: jest.fn() }));

const holes = Array.from({ length: 18 }, (_, i) => ({
	ref: String(i + 1),
	par: 4,
	strokeIndex: i + 1,
}));
type Player = {
	name: string;
	handicapIndex?: number;
	playingHandicap?: number;
};
const active = (
	scores: {
		holeIndex: number;
		playerIndex: number;
		strokes?: number;
		nr?: boolean;
	}[],
	players: Player[] = [
		{ name: "Eric", handicapIndex: 12, playingHandicap: 14 },
	],
	simulated = false,
) =>
	({
		round: { format: "stableford", players, simulated },
		holes,
		scores,
	}) as unknown as Parameters<typeof finishQuestion>[0];
const played = (n: number, playerIndex = 0) =>
	Array.from({ length: n }, (_, holeIndex) => ({
		holeIndex,
		playerIndex,
		strokes: 5,
	}));

describe("finishing a round early (APP-2061)", () => {
	it("fills the holes not played with the expected score", () => {
		const q = finishQuestion(active(played(12)), en, "en");
		expect(q.title).toBe("Finish with 12 of 18 holes?");
		expect(q.message).toBe(en.scorecard.finishEarlyMessage);
		expect(q.confirmLabel).toBe("Finish with 12 holes");
	});

	it("promises no differential to a player without an index", () => {
		const q = finishQuestion(
			active(played(12), [{ name: "Eric", playingHandicap: 14 }]),
			en,
			"en",
		);
		expect(q.message).toBe(en.scorecard.finishEarlyPlain);
	});

	it("promises no differential when the owner picked up a complete hole", () => {
		const scores = played(12);
		scores[3] = { holeIndex: 3, playerIndex: 0, nr: true } as never;
		const q = finishQuestion(active(scores), en, "en");
		expect(q.message).toBe(en.scorecard.finishEarlyPlain);
	});

	it("says a round under 9 holes doesn't count", () => {
		expect(finishQuestion(active(played(3)), en, "en").message).toBe(
			en.scorecard.finishTooShort,
		);
	});

	it("promises no differential for a full round with a pick-up (review)", () => {
		const scores = played(18);
		scores[3] = { holeIndex: 3, playerIndex: 0, nr: true } as never;
		expect(finishQuestion(active(scores), en, "en").message).toBe(
			en.scorecard.finishPlainMessage,
		);
		expect(finishQuestion(active(played(18)), en, "en").message).toBe(
			en.scorecard.finishMessage,
		);
	});

	it("promises no differential on a 12-hole course or a 9-hole round without an index", () => {
		const twelve = {
			...active(played(12)),
			holes: holes.slice(0, 12),
		} as typeof active extends (...a: never[]) => infer R ? R : never;
		expect(finishQuestion(twelve, en, "en").message).toBe(
			en.scorecard.finishPlainMessage,
		);
		const nine = {
			...active(played(9), [{ name: "Eric", playingHandicap: 7 }]),
			holes: holes.slice(0, 9),
		} as typeof twelve;
		expect(finishQuestion(nine, en, "en").message).toBe(
			en.scorecard.finishPlainMessage,
		);
	});

	it("names one hole in the singular", () => {
		expect(finishLabel(active(played(1)), en, "en")).toBe("Finish with 1 hole");
	});

	it("finishes only with a hole every player finished", () => {
		const two = [
			{ name: "Eric", handicapIndex: 12, playingHandicap: 14 },
			{ name: "Jan" },
		];
		expect(canFinish(active([], two))).toBe(false);
		expect(canFinish(active(played(4), two))).toBe(false);
		expect(canFinish(active([...played(4), ...played(1, 1)], two))).toBe(true);
		// A simulation is deleted on finish, so it may end at any time.
		expect(canFinish(active([], two, true))).toBe(true);
	});
});
