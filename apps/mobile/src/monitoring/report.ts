import {
	type ConvexCallFailure,
	withholdConvexCallFailure,
} from "@fairway/core/convex-failures";
import * as Sentry from "@sentry/react-native";
import { sentryEnabled } from "./init";

const reported = new WeakSet<Error>();

/**
 * Reports a caught error once per error object, keeping its stack. For error
 * boundaries, which swallow what the global handler would otherwise see.
 * Never throws; the caller still renders its own error UI.
 */
export function reportError(error: unknown) {
	send(error);
}

/**
 * Reports a failed Convex call as its function name and error class only,
 * never its message or arguments (APP-1054). The error object counts as
 * reported, and the SDK marks it captured, so neither an error boundary nor
 * the global handler sends it again with its message.
 */
export function reportConvexCallFailure(
	error: unknown,
	failure: ConvexCallFailure,
) {
	send(error, failure);
}

function send(error: unknown, failure?: ConvexCallFailure) {
	if (!sentryEnabled) return;
	const value =
		error instanceof Error ? error : new Error("Non-Error value thrown");
	if (reported.has(value)) return;
	reported.add(value);
	try {
		if (!failure) {
			Sentry.captureException(value);
			return;
		}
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
