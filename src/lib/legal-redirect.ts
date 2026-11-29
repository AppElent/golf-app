// The Worker's 301 for the old /privacy and /support (APP-630): the pages
// live on appelent.nl now, in the visitor's language.
import {
	type LegalLocale,
	type LegalPage,
	legalPageUrl,
} from "@fairway/core/legal";

const LEGAL_PATHS: Record<string, LegalPage> = {
	"/privacy": "privacy",
	"/support": "support",
};

/** The `lang` cookie when it names a locale, else the first nl or en in Accept-Language, else English. */
function requestLocale(request: Request): LegalLocale {
	const cookie = request.headers
		.get("cookie")
		?.split(/;\s*/)
		.find((entry) => entry.startsWith("lang="))
		?.slice("lang=".length);
	if (cookie === "nl" || cookie === "en") return cookie;
	for (const part of (request.headers.get("accept-language") ?? "").split(
		",",
	)) {
		const tag = part.split(";")[0]?.trim().toLowerCase() ?? "";
		if (tag === "nl" || tag.startsWith("nl-")) return "nl";
		if (tag === "en" || tag.startsWith("en-")) return "en";
	}
	return "en";
}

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
