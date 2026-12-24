import {
	courseMatches,
	createIssues,
	isDay,
	localDay,
	ratedTees,
} from "./competition-create-model";

it("writes today as the phone's calendar day", () => {
	expect(localDay(new Date(2026, 11, 5, 23, 30))).toBe("2026-12-05");
});

it("accepts only real days", () => {
	expect(isDay("2026-12-26")).toBe(true);
	expect(isDay("2026-02-30")).toBe(false);
	expect(isDay("26-12-2026")).toBe(false);
	expect(isDay("")).toBe(false);
});

it("keeps tees in play with a course and slope rating", () => {
	const tees = [
		{ name: "Geel", courseRating: 71.2, slopeRating: 128 },
		{ name: "Oud", courseRating: 70, slopeRating: 120, retired: true },
		{ name: "Onbekend", courseRating: 0, slopeRating: 0 },
	];
	expect(ratedTees(tees).map((t) => t.name)).toEqual(["Geel"]);
});

it("names what still stops the form", () => {
	const ok = {
		name: "Kerstcup",
		date: "2026-12-26",
		courseId: "c",
		teeId: "t",
		holeRefs: ["1"],
		incomplete: [],
	};
	expect(createIssues(ok)).toEqual([]);
	expect(createIssues({ ...ok, name: " ", date: "x" })).toEqual([
		"nameRequired",
		"dateInvalid",
	]);
	expect(createIssues({ ...ok, courseId: null, teeId: null })).toEqual([
		"pickCourse",
	]);
	expect(createIssues({ ...ok, teeId: null, holeRefs: [] })).toEqual([
		"pickTee",
		"pickHoles",
	]);
	expect(createIssues({ ...ok, incomplete: ["3"] })).toEqual([
		"incompleteHoles",
	]);
});

it("finds courses by name, club or city, home course first", () => {
	const courses = [
		{ _id: "a", name: "Amstelborgh", city: "Amsterdam" },
		{ _id: "b", name: "Broekpolder", city: "Vlaardingen" },
		{ _id: "c", name: "Oude Maas", club: "GC De Oude Maas", city: "Rhoon" },
		{ _id: "d", name: "Weg", retired: true },
	];
	expect(courseMatches(courses, "", "c").map((c) => c._id)).toEqual([
		"c",
		"a",
		"b",
	]);
	expect(courseMatches(courses, "rhoon", null).map((c) => c._id)).toEqual([
		"c",
	]);
	expect(courseMatches(courses, "", null, 1)).toHaveLength(1);
});
