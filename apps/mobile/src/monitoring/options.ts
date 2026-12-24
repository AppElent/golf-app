/**
 * What the phone sends to Sentry, as plain data so a test can run it without
 * the SDK. `init.ts` is the only module that initialises the SDK.
 * Policy: docs/runbooks/mobile.md#monitoring.
 */
import type { Breadcrumb, ErrorEvent, Event } from "@sentry/react-native";
import type { Messages } from "../i18n/messages/en";
import type { Tokens } from "../theme/tokens";

type SentryEnvironment = "development" | "preview" | "production";

/**
 * A DSN is required, and a development bundle stays silent unless
 * `EXPO_PUBLIC_SENTRY_DEBUG=1` asks for it: Metro bundles run from a laptop
 * and their errors are not golfers'.
 */
export function shouldInitSentry(config: {
	dsn: string | undefined;
	dev: boolean;
	debug: string | undefined;
}): boolean {
	if (!config.dsn) return false;
	return !config.dev || config.debug === "1";
}

/** The EAS Update channel a build was made for is its deployment. */
export function environmentFromChannel(
	channel: string | null | undefined,
	dev: boolean,
): SentryEnvironment {
	if (channel === "preview" || channel === "development") return channel;
	return dev ? "development" : "production";
}

function stripQuery(url: unknown): unknown {
	return typeof url === "string" ? url.split(/[?#]/)[0] : url;
}

/** Drops request details and user identity; keeps the stack and tags. */
export function sanitizeEvent(event: ErrorEvent): ErrorEvent {
	const { user: _user, request, ...rest } = event;
	return {
		...rest,
		...(request ? { request: { url: stripQuery(request.url) as string } } : {}),
	};
}

/**
 * Feedback skips `beforeSend`, so a registered event processor gives the
 * report the same treatment: no user, no contact fields, no query string.
 * Other events pass through to the error hooks untouched.
 */
export function sanitizeFeedbackEvent<T extends Event>(event: T): T {
	if (event.type !== "feedback") return event;
	const feedback = event.contexts?.feedback as
		| { url?: string; contact_email?: string; name?: string }
		| undefined;
	if (feedback) {
		delete feedback.contact_email;
		delete feedback.name;
		if (feedback.url) feedback.url = stripQuery(feedback.url) as string;
	}
	const { user: _user, request: _request, ...rest } = event;
	return rest as T;
}

/**
 * The feedback form: no name or email field, an optional screenshot the
 * golfer takes themselves, and opened by a shake or the Profile row. Shake is
 * started by `shake-to-report`, which pauses it while anything is presented
 * over the screen (a sheet, modal, alert, browser, context menu or sign-in).
 */
export const FEEDBACK_OPTIONS = {
	enableShakeToReport: false,
	showName: false,
	showEmail: false,
	isNameRequired: false,
	isEmailRequired: false,
	enableScreenshot: false,
	enableTakeScreenshot: true,
	showBranding: false,
} as const;

/** The form in Fairway's colors instead of Sentry's purple. */
export function feedbackTheme(colors: Tokens) {
	return {
		background: colors.bg,
		foreground: colors.text,
		accentBackground: colors.accentFill,
		accentForeground: colors.onAccent,
		border: colors.border,
	};
}

/** The form's labels in the golfer's language. */
export function feedbackLabels(text: Messages["feedback"]) {
	return {
		formTitle: text.report,
		messageLabel: text.message,
		isRequiredLabel: text.required,
		messagePlaceholder: text.placeholder,
		submitButtonLabel: text.submit,
		cancelButtonLabel: text.cancel,
		addScreenshotButtonLabel: text.add,
		captureScreenshotButtonLabel: text.take,
		removeScreenshotButtonLabel: text.remove,
		errorTitle: text.report,
		formError: text.error,
		genericError: text.error,
		captureScreenshotError: text.error,
		successMessageText: text.success,
	};
}

/**
 * Breadcrumbs keep their shape without query strings. Console breadcrumbs are
 * dropped, as on the web: their message can hold player names or positions,
 * and the Convex client logs a failed call's full server error there before a
 * caught failure is reported with its message withheld (APP-1054).
 */
export function sanitizeBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
	if (breadcrumb.category === "console") return null;
	if (!breadcrumb.data) return breadcrumb;
	const data = { ...breadcrumb.data };
	for (const key of ["url", "from", "to"]) {
		if (key in data) data[key] = stripQuery(data[key]);
	}
	return { ...breadcrumb, data };
}

/**
 * Errors only: tracing, profiling, replay, sessions and screenshots are off —
 * nothing needs them yet and they cost quota (and a screenshot of a scorecard
 * would carry names).
 */
export function buildSentryOptions(config: {
	dsn: string;
	environment: SentryEnvironment;
	/** Unset keeps the SDK's `<bundle id>@<version>+<build>`. */
	release?: string;
}) {
	return {
		dsn: config.dsn,
		environment: config.environment,
		...(config.release ? { release: config.release } : {}),
		sendDefaultPii: false,
		attachStacktrace: true,
		maxBreadcrumbs: 30,
		enableAutoSessionTracking: false,
		enableAppStartTracking: false,
		enableNativeFramesTracking: false,
		enableStallTracking: false,
		enableAutoPerformanceTracing: false,
		attachScreenshot: false,
		attachViewHierarchy: false,
		// The JS scrubbers are the only place the policy is enforced.
		enableNdkScopeSync: false,
		initialScope: { tags: { app: "fairway-mobile" } },
		beforeSend: (event: ErrorEvent) => sanitizeEvent(event),
		beforeBreadcrumb: (breadcrumb: Breadcrumb) =>
			sanitizeBreadcrumb(breadcrumb),
	};
}

/** A route as its file pattern (`/(app)/play/[roundId]`), never with ids. */
export function routeName(segments: readonly string[]): string {
	return `/${segments.join("/")}`;
}
