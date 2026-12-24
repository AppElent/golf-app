/**
 * Every link the system hands the app passes here before the router reads it
 * (app-links standard, APP-124). A claimed web link
 * (`https://fairway.appelent.nl/live/<code>`) opens its route; any other web
 * link, and a malformed claimed one, opens home. Every other link (sign-in
 * callbacks, notification routes) goes on unchanged
 * (`src/lib/app-links.ts`).
 */
import { appLinks } from "../src/lib/app-links";

export function redirectSystemPath({
	path,
}: {
	path: string;
	initial: boolean;
}) {
	return appLinks.systemPath(path);
}
