import { withholdConvexCallFailure } from "@fairway/core/convex-failures";
import * as Sentry from "@sentry/react";
import { afterAll, expect, it } from "vitest";

// The real browser SDK: what would leave the browser for a caught Convex call
// failure (APP-1054).
const sent: Sentry.ErrorEvent[] = [];
Sentry.init({
	dsn: "https://public@o0.ingest.sentry.io/0",
	defaultIntegrations: false,
	beforeSend: (event) => {
		sent.push(event);
		return null;
	},
});
afterAll(() => Sentry.close());

it("sends the function and error class once, never the message", async () => {
	const error = new Error(
		"[CONVEX A(rounds:finishRound)] [Request ID: 1] Server Error\nUncaught TypeError: Anna de Vries",
	);
	Sentry.withScope((scope) => {
		scope.addEventProcessor((event) =>
			withholdConvexCallFailure(event, {
				func: "rounds:finishRound",
				kind: "action",
				errorClass: "TypeError",
			}),
		);
		Sentry.captureException(error);
	});
	// What a React error boundary would do if it later caught the same error.
	Sentry.captureException(error);
	await Sentry.flush(100);

	expect(sent).toHaveLength(1);
	expect(JSON.stringify(sent[0])).not.toContain("Vries");
	expect(sent[0]).toMatchObject({
		tags: { func: "rounds:finishRound", func_type: "action" },
		fingerprint: ["convex-call-failure", "rounds:finishRound"],
		exception: {
			values: [
				{
					type: "ConvexCallFailed",
					value: "rounds:finishRound: TypeError (message withheld)",
				},
			],
		},
	});
	expect(
		sent[0]?.exception?.values?.[0]?.stacktrace?.frames?.length,
	).toBeGreaterThan(0);
});
