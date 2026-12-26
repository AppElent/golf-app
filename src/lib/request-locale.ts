/** The `lang` cookie when it names a locale, else the first nl or en in Accept-Language, else English. */
export function requestLocale(request: Request): "en" | "nl" {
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
