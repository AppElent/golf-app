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
