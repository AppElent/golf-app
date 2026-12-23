import { nextRound, openSetupSteps, shouldOpenFirstRun } from "./home-model";

const pan = { _id: "pan", name: "De Pan", location: { lat: 52.08, lng: 5.25 } };
const zeewolde = {
	_id: "zee",
	name: "Zeewolde",
	location: { lat: 52.33, lng: 5.53 },
};
const courses = [pan, zeewolde];

describe("nextRound", () => {
	it("resumes an active round before anything else", () => {
		expect(
			nextRound({
				active: true,
				courses,
				position: zeewolde.location,
				homeCourseId: "pan",
			}),
		).toEqual({ kind: "resume" });
	});

	it("offers the course the golfer is at, over the home course", () => {
		expect(
			nextRound({
				active: false,
				courses,
				position: { lat: 52.331, lng: 5.531 },
				homeCourseId: "pan",
			}),
		).toEqual({ kind: "start", course: zeewolde, reason: "here" });
	});

	it("offers the home course when the nearest course is far away", () => {
		expect(
			nextRound({
				active: false,
				courses,
				position: { lat: 51.5, lng: 4.0 },
				homeCourseId: "pan",
			}),
		).toEqual({ kind: "start", course: pan, reason: "home" });
	});

	it("offers the home course without a fix", () => {
		expect(
			nextRound({
				active: false,
				courses,
				position: null,
				homeCourseId: "pan",
			}),
		).toEqual({ kind: "start", course: pan, reason: "home" });
	});

	it("asks to choose a course with nothing to offer", () => {
		expect(
			nextRound({ active: false, courses, position: null, homeCourseId: null }),
		).toEqual({ kind: "choose" });
		expect(
			nextRound({
				active: false,
				courses: [],
				position: { lat: 52.08, lng: 5.25 },
				homeCourseId: "gone",
			}),
		).toEqual({ kind: "choose" });
	});
});

describe("first run", () => {
	const fresh = { handicapIndex: null, homeCourseId: null, clubCount: 0 };
	const ready = { handicapIndex: 12.3, homeCourseId: null, clubCount: 9 };

	it("opens once for an account without a handicap or clubs", () => {
		expect(
			shouldOpenFirstRun({ seen: false, active: false, account: fresh }),
		).toBe(true);
		expect(
			shouldOpenFirstRun({
				seen: false,
				active: false,
				account: { ...ready, clubCount: 0 },
			}),
		).toBe(true);
		expect(
			shouldOpenFirstRun({ seen: true, active: false, account: fresh }),
		).toBe(false);
	});

	it("never opens for an account with a handicap and a bag, or over a round", () => {
		expect(
			shouldOpenFirstRun({ seen: false, active: false, account: ready }),
		).toBe(false);
		expect(
			shouldOpenFirstRun({ seen: false, active: true, account: fresh }),
		).toBe(false);
	});

	it("lists the steps still open, in first-run order", () => {
		expect(openSetupSteps(fresh)).toEqual(["handicap", "homeCourse", "bag"]);
		expect(openSetupSteps(ready)).toEqual(["homeCourse"]);
		expect(openSetupSteps({ ...ready, homeCourseId: "pan" })).toEqual([]);
	});
});
