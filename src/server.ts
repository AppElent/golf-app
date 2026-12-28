/**
 * Worker entry (`wrangler.jsonc` `main`). Deployed requests run through
 * Sentry's Cloudflare wrapper; local ones skip it entirely, because Wrangler
 * and `vite preview` can serve a production build with production bindings.
 * Policy: docs/runbooks/sentry.md.
 */
import * as Sentry from "@sentry/cloudflare";
import handler from "@tanstack/react-start/server-entry";
import { isRetiredPath } from "./components/app-links";
import { inviteLanding } from "./lib/invite-landing";
import { legalRedirect } from "./lib/legal-redirect";
import {
	type LiveShareLimits,
	liveShareLimit,
} from "./lib/live-share/rate-limit";
import { mcpResponse } from "./lib/mcp/route";
import {
	isLocalReportingUrl,
	sentryEnvironment,
	sharedSentryOptions,
} from "./lib/observability/config";
import { isVersionRequest, versionResponse } from "./lib/release/version";

type SentryEnv = {
	/** Runtime override of the build-time DSN. */
	SENTRY_DSN?: string;
	/** Set per deployment, e.g. `--var environment_name:preview`. */
	environment_name?: string;
};

type Env = SentryEnv & LiveShareLimits;

const instrumentedHandler = Sentry.withSentry(
	(env: SentryEnv) => {
		const dsn: string | undefined =
			env.SENTRY_DSN || import.meta.env.VITE_SENTRY_DSN;
		const environment = sentryEnvironment(
			env.environment_name || import.meta.env.VITE_SENTRY_ENVIRONMENT,
		);
		return {
			...sharedSentryOptions(environment),
			dsn,
			enabled: Boolean(dsn) && !import.meta.env.DEV,
			initialScope: { tags: { app: "fairway-web-server" } },
		};
	},
	{
		async fetch(request: Request, _env: SentryEnv, _ctx: ExecutionContext) {
			const mcp = mcpResponse(request);
			if (mcp) return mcp;
			const response = await handler.fetch(request);
			// Start can turn an SSR error into a 500 response instead of throwing.
			if (response.status >= 500) {
				Sentry.captureMessage("TanStack Start returned a server error", {
					level: "error",
					tags: { status: response.status },
				});
			}
			return response;
		},
	},
);

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext) {
		// Answered before Start and Sentry: cheap, uncached, never an error.
		const invite = inviteLanding(request);
		if (invite) return invite;
		if (isVersionRequest(request)) {
			return versionResponse(
				sentryEnvironment(
					env.environment_name || import.meta.env.VITE_SENTRY_ENVIRONMENT,
				),
			);
		}
		// The web's round screens were retired (APP-235); old links land on
		// "Open the Fairway app".
		const url = new URL(request.url);
		// The privacy policy and support page moved to appelent.nl (APP-630).
		const legal = legalRedirect(request);
		if (legal) return legal;
		if (isRetiredPath(url.pathname)) {
			return Response.redirect(new URL("/", url).href, 301);
		}
		// Separate per-address budgets for shared rounds and competition boards.
		const limited = await liveShareLimit(request, env);
		if (limited) return limited;
		if (isLocalReportingUrl(request.url)) {
			return mcpResponse(request) ?? handler.fetch(request);
		}
		return instrumentedHandler.fetch(request, env, ctx);
	},
};
