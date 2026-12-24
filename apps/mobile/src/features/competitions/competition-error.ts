import { isConvexError } from "@fairway/core/convex-failures";
import type { Messages } from "../../i18n/messages/en";

type Errors = Messages["competitions"]["errors"];

/** A competition refusal (`ConvexError({ code })`) as copy, else the screen's own text. */
export function competitionErrorText(
	errors: Errors,
	error: unknown,
	fallback: string,
): string {
	if (!isConvexError(error)) return fallback;
	const data = error.data as { code?: unknown } | null;
	const code = typeof data?.code === "string" ? data.code : null;
	return code && code in errors ? errors[code as keyof Errors] : fallback;
}
