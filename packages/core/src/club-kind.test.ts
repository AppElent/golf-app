import { describe, expect, it } from "vitest";
import { clubKind } from "./club-kind";
import { DEFAULT_BAG } from "./club-suggest";

describe("clubKind", () => {
	it("recognises the full standard bag in order", () => {
		expect(DEFAULT_BAG.map(({ name }) => clubKind(name))).toEqual([
			"driver",
			"wood",
			"wood",
			"iron",
			"iron",
			"iron",
			"iron",
			"iron",
			"iron",
			"wedge",
			"wedge",
			"wedge",
		]);
	});
	const examples = {
		driver: [" DR ", "1 w", "1-W", "Driver Bliksem"],
		wood: ["hout", "Houten 5", "wood3", "3-w"],
		hybrid: ["HYBRID", "Hybride 2", "Rescue 4", "4h"],
		iron: [
			"Ijzer 7",
			"IJzer 7 met verlengde shaft",
			"7i",
			"Iron-6",
			"7 i links",
		],
		wedge: [
			"LW",
			"AW",
			"Wedge",
			"sand wedge",
			"gap-wedge",
			"Pitching Wedge Tour",
			"lobwedge",
			"40°",
			"56°",
			"69°",
		],
		putter: ["Putter", "pt"],
		other: [
			"Chipper",
			"Bliksem",
			"39°",
			"70°",
			"56",
			"11i",
			"ironman",
			"DriverX",
			"Blue Driver",
		],
	};
	for (const [kind, names] of Object.entries(examples)) {
		it.each(names)(`recognises %s as ${kind}`, (name) =>
			expect(clubKind(name)).toBe(kind),
		);
	}
	it("leaves an empty draft without a picture", () =>
		expect(clubKind("  ")).toBeNull());
});
