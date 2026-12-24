import {
	boardLink,
	correctionDraft,
	flightThru,
	playerNames,
} from "./competition-manage-model";

const flight = {
	players: [
		{ name: "Anna", results: [4, 5, null, "nr" as const] },
		{ name: "Bas", results: [5, null, null, 6] },
	],
};

it("links the public leaderboard", () => {
	expect(boardLink("K7M4QP")).toBe("https://fairway.appelent.nl/live/K7M4QP");
});

it("counts holes every player has a result for", () => {
	expect(flightThru(flight)).toBe(2);
	expect(flightThru({ players: [] })).toBe(0);
});

it("starts a correction from the saved hole", () => {
	expect(correctionDraft(flight, 1)).toEqual([5, null]);
	expect(correctionDraft(flight, 3)).toEqual(["nr", 6]);
});

it("joins the players' names", () => {
	expect(playerNames(flight)).toBe("Anna, Bas");
});
