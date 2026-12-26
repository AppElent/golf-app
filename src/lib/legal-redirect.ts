// The Worker's 301 for the old /privacy and /support (APP-630): the pages
// live on appelent.nl now, in the visitor's language.
import { type LegalPage, legalPageUrl } from "@fairway/core/legal";
import { requestLocale } from "./request-locale";

const LEGAL_PATHS: Record<string, LegalPage> = {
	"/privacy": "privacy",
	"/support": "support",
};

/** The 301 for an old /privacy or /support request, or null for any other request. */
export function legalRedirect(request: Request): Response | null {
	if (request.method !== "GET" && request.method !== "HEAD") return null;
	const path = new URL(request.url).pathname.replace(/\/+$/, "");
	const page = LEGAL_PATHS[path];
	if (!page) return null;
	return new Response(null, {
		status: 301,
		headers: {
			Location: legalPageUrl(page, requestLocale(request)),
			"Cache-Control": "private, max-age=86400",
			Vary: "Cookie, Accept-Language",
		},
	});
}
