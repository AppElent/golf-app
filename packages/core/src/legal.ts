// The privacy policy and support page live on appelent.nl, one for every
// AppElent app (APP-630). The web's old /privacy and /support answer 301
// there (src/lib/legal-redirect.ts); the phone app links there directly.

export type LegalPage = "privacy" | "support";
export type LegalLocale = "nl" | "en";

const SITE = "https://appelent.nl";
/** This app's section in the shared policy, `#app-<id>`. */
const APP_SECTION = "app-fairway";

/** appelent.nl's page in the given language: Dutch at the root, English under /en. */
export function legalPageUrl(page: LegalPage, locale: LegalLocale): string {
	const prefix = locale === "nl" ? "" : "/en";
	const hash = page === "privacy" ? `#${APP_SECTION}` : "";
	return `${SITE}${prefix}/${page}${hash}`;
}
