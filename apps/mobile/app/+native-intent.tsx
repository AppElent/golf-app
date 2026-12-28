/**
 * Every link the system hands the app passes here before the router reads it
 * (app-links standard, APP-124). A claimed web link
 * (`https://fairway.appelent.nl/live/<code>`) opens its route; any other web
 * link, and a malformed claimed one, opens home. Every other link (sign-in
 * callbacks, notification routes) goes on unchanged
 * (`src/lib/app-links.ts`).
 *
 * A web link the user opens replaces a link held for sign-in
 * (`pending-link.ts`): the latest wins, and a link to home holds nothing.
 * A sign-in callback, which passes through, keeps it.
 */
import { appLinks } from "../src/lib/app-links";
import { rememberPendingLink } from "../src/lib/pending-link";

export function redirectSystemPath({
	path,
}: {
	path: string;
	initial: boolean;
}) {
	const route = appLinks.systemPath(path);
	if (route !== path || appLinks.routeFromUrl(path) !== null) {
		rememberPendingLink(route.startsWith("/join/") ? route : null);
	}
	return route;
}
