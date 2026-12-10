import { ConvexError, type Value } from "convex/values";
import { convexErrorMessage } from "./error-message";

const TECHNICAL = "[CONVEX M(rounds:abandon)] [Request ID: 1] Server Error";
const shown = (error: unknown) => convexErrorMessage(error, "Own text.");

/** As the Convex client rejects: a technical `message`, the payload in `data`. */
function refusal(data: Value) {
	const error = new ConvexError(data);
	error.message = `${TECHNICAL}\nUncaught ConvexError: refused`;
	return error;
}

describe("convexErrorMessage", () => {
	it.each([
		["a server error", new Error(TECHNICAL)],
		[
			"a server error with more lines",
			new Error(
				`${TECHNICAL}\nUncaught Error: Round not found.\n    at handler`,
			),
		],
		[
			"a lost connection",
			new Error("Connection lost while action was in flight"),
		],
		["a failure on the phone", new TypeError("undefined is not a function")],
		["something that is no error", "nope"],
		["nothing", undefined],
	])("shows the screen's own text for %s", (_case, error) => {
		expect(shown(error)).toBe("Own text.");
	});

	it.each<[string, Value]>([
		["a string", "Course not found."],
		["an object", { code: "invalid", message: "Course not found." }],
	])("shows the message a ConvexError carries in %s", (_case, data) => {
		expect(shown(refusal(data))).toBe("Course not found.");
	});

	it.each([
		["one prefix", "[rounds] Round not found."],
		[
			"more prefixes",
			"[CONVEX M(rounds:get)] [Request ID: 1] Round not found.",
		],
		["a prefix after a space", " [rounds]Round not found."],
	])("shows a ConvexError's message without %s", (_case, message) => {
		expect(shown(refusal(message))).toBe("Round not found.");
		expect(shown(refusal({ code: "invalid", message }))).toBe(
			"Round not found.",
		);
	});

	it("keeps brackets inside a ConvexError's message", () => {
		expect(shown(refusal("Hole 3 [par 4] not found."))).toBe(
			"Hole 3 [par 4] not found.",
		);
	});

	it.each([
		["the client's technical text", TECHNICAL],
		["a request ID and a server error", "[Request ID: 1] Server Error"],
		["a server error", "Server Error"],
		["a request ID further on", "Round not found. [Request ID: 1]"],
		["a Convex marker further on", "Failed: [CONVEX M(rounds:get)] refused"],
		["only a prefix", "[rounds]"],
	])(
		"shows the screen's own text for a ConvexError whose message is %s",
		(_case, message) => {
			expect(shown(refusal(message))).toBe("Own text.");
			expect(shown(refusal({ code: "invalid", message }))).toBe("Own text.");
		},
	);

	it.each<[string, Value]>([
		["only a code", { code: "courseInActiveRound" }],
		["a message that is no text", { message: 42 }],
		["an empty message", { message: " " }],
		["an empty string", ""],
		["null", null],
		["a list", ["Course not found."]],
	])("shows the screen's own text for a ConvexError with %s", (_case, data) => {
		expect(shown(refusal(data))).toBe("Own text.");
	});
});
