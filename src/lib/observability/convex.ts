import {
	type ConvexCallFailure,
	reportConvexCallFailures,
	withholdConvexCallFailure,
} from "@fairway/core/convex-failures";
import * as Sentry from "@sentry/react";
import type { ConvexReactClient } from "convex/react";
import { getFunctionName } from "convex/server";

/**
 * Makes every query, mutation and action this browser runs report an
 * unexpected failure, including one the UI catches and only shows (APP-1054).
 * `useMutation` and `useAction` call through these methods. Mutations also get
 * a span. A `useQuery` subscription's failure surfaces through React error
 * handling instead (`src/client.tsx`).
 */
export function instrumentConvexClient(
	client: ConvexReactClient,
): ConvexReactClient {
	const mutation = client.mutation.bind(client);
	client.mutation = (reference, ...args) =>
		Sentry.startSpan(
			{ name: getFunctionName(reference), op: "convex.mutation" },
			() => mutation(reference, ...args),
		);
	reportConvexCallFailures(client, {
		functionName: getFunctionName,
		report: reportConvexCallFailure,
	});
	return client;
}

const reported = new WeakSet<object>();

/**
 * Reports a failed Convex call once, as its function name and error class
 * only: never the message or arguments. The SDK marks the error captured, so
 * an error boundary that later catches the same error does not send it again
 * with its message. Never throws into the caller.
 */
export function reportConvexCallFailure(
	error: unknown,
	failure: ConvexCallFailure,
): void {
	const value =
		error instanceof Error
			? error
			: new Error("Operation failed with a non-Error value");
	if (reported.has(value)) return;
	reported.add(value);
	try {
		Sentry.withScope((scope) => {
			scope.addEventProcessor((event) =>
				withholdConvexCallFailure(event, failure),
			);
			Sentry.captureException(value);
		});
	} catch {
		// Reporting must never break the UI path that called it.
	}
}
