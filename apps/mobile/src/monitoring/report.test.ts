const mockCaptureException = jest.fn();
const mockCaptureMessage = jest.fn();
const mockProcessors: Array<(event: Record<string, unknown>) => unknown> = [];
const mockWithScope = jest.fn((callback: (scope: unknown) => void) =>
	callback({
		addEventProcessor: (processor: (typeof mockProcessors)[number]) =>
			mockProcessors.push(processor),
	}),
);
jest.mock("@sentry/react-native", () => ({
	captureException: (error: unknown) => mockCaptureException(error),
	captureMessage: (message: string, context: unknown) =>
		mockCaptureMessage(message, context),
	withScope: (callback: (scope: unknown) => void) => mockWithScope(callback),
}));
jest.mock("./init", () => ({ sentryEnabled: true }));

import {
	reportConvexCallFailure,
	reportError,
	reportLiveCardRefused,
	reportWatchEntryRejected,
} from "./report";

beforeEach(() => {
	mockCaptureException.mockReset();
	mockCaptureMessage.mockReset();
	mockWithScope.mockClear();
	mockProcessors.length = 0;
});

describe("reportError", () => {
	it("reports an error once, with its original stack", () => {
		const error = new Error("boom");
		reportError(error);
		reportError(error);
		expect(mockCaptureException).toHaveBeenCalledTimes(1);
		expect(mockCaptureException).toHaveBeenCalledWith(error);
	});

	it("never throws into the UI path", () => {
		mockCaptureException.mockImplementationOnce(() => {
			throw new Error("sdk down");
		});
		expect(() => reportError(new Error("x"))).not.toThrow();
	});
});

describe("reportConvexCallFailure", () => {
	it("sends the function name and error class once, never the message", () => {
		const error = new Error(
			"[CONVEX M(rounds:setScore)] [Request ID: 1] Server Error\nUncaught TypeError: Anna de Vries",
		);
		reportConvexCallFailure(error, {
			func: "rounds:setScore",
			kind: "mutation",
			errorClass: "TypeError",
		});
		// An error boundary catching the same error later sends nothing more.
		reportError(error);

		expect(mockCaptureException).toHaveBeenCalledTimes(1);
		expect(mockCaptureException).toHaveBeenCalledWith(error);
		const event = mockProcessors[0]?.({
			tags: { app: "fairway-mobile" },
			exception: { values: [{ type: "Error", value: error.message }] },
		});
		expect(JSON.stringify(event)).not.toContain("Vries");
		expect(event).toMatchObject({
			tags: {
				app: "fairway-mobile",
				func: "rounds:setScore",
				func_type: "mutation",
			},
			fingerprint: ["convex-call-failure", "rounds:setScore"],
			exception: {
				values: [
					{
						type: "ConvexCallFailed",
						value: "rounds:setScore: TypeError (message withheld)",
					},
				],
			},
		});
	});
});

describe("reportLiveCardRefused", () => {
	it("sends the error class only, once per launch", () => {
		reportLiveCardRefused("ERR_START_LIVE_ACTIVITY");
		reportLiveCardRefused("ERR_START_LIVE_ACTIVITY");
		expect(mockCaptureMessage.mock.calls).toEqual([
			[
				"Live hole card refused",
				{
					level: "warning",
					tags: { reason: "ERR_START_LIVE_ACTIVITY" },
					fingerprint: ["live-hole-card-refused", "ERR_START_LIVE_ACTIVITY"],
				},
			],
		]);
	});
});

describe("reportWatchEntryRejected", () => {
	it("sends the entry's kind, round and reason only", () => {
		reportWatchEntryRejected({
			kind: "score",
			roundId: "r1",
			reason: "ConvexError",
		});
		expect(mockCaptureMessage).toHaveBeenCalledWith("Watch entry rejected", {
			level: "warning",
			tags: { watch_entry_kind: "score", reason: "ConvexError" },
			contexts: { watchEntry: { roundId: "r1" } },
			fingerprint: ["watch-entry-rejected", "ConvexError"],
		});
	});

	it("never throws into the reply to the watch", () => {
		mockCaptureMessage.mockImplementationOnce(() => {
			throw new Error("sdk down");
		});
		expect(() =>
			reportWatchEntryRejected({ kind: "hole", roundId: "r1", reason: "x" }),
		).not.toThrow();
	});
});
