import type { LatLng } from "./geo";
import { MAX_COURSE_TEXT } from "./scorecard";

export const MAX_SUGGESTION_LENGTH = 2000;

// --- "Course not listed?" (APP-2064, designs/catalog/datamodel.md § 3) ---

/** Open `missing-course` suggestions one user may have at a time. */
export const MAX_OPEN_MISSING_COURSES = 5;

/** A client retry key (a UUID): a photo's `uploadKey`, a draft's `submissionKey`. */
export const RETRY_KEY = /^[A-Za-z0-9-]{8,64}$/;

/** Unattached suggestion photos one user may hold at a time. */
export const MAX_UNATTACHED_PHOTOS = 5;

/** A suggestion photo's largest size. The phone resizes to well below it. */
export const MAX_SUGGESTION_PHOTO_BYTES = 3 * 1024 * 1024;

/** The longest side the phone resizes a scorecard photo to, in pixels. */
export const SUGGESTION_PHOTO_EDGE = 2048;

/** The Netherlands' bounding box, with a margin: the catalog is Dutch only. */
const NETHERLANDS = { south: 50.7, north: 53.6, west: 3.3, east: 7.25 };

/** Where the map opens when the phone has no location: the whole country. */
export const NETHERLANDS_REGION = {
	latitude: 52.2,
	longitude: 5.3,
	latitudeDelta: 3.4,
	longitudeDelta: 3.8,
} as const;

/** `ConvexError` codes `suggestMissing` and the photo upload refuse with. */
export type MissingCourseError =
	| "suggestionClub"
	| "suggestionLocation"
	| "suggestionLimit"
	| "suggestionPhoto";

/** The club name as stored, or the error code when it is empty or too long. */
export function checkMissingClub(
	club: string,
): { club: string } | { error: "suggestionClub" } {
	const text = club.trim();
	if (text.length === 0 || text.length > MAX_COURSE_TEXT) {
		return { error: "suggestionClub" };
	}
	return { club: text };
}

/** True when the pin lies in the Netherlands (its bounding box). */
export function inNetherlands({ lat, lng }: LatLng): boolean {
	return (
		Number.isFinite(lat) &&
		Number.isFinite(lng) &&
		lat >= NETHERLANDS.south &&
		lat <= NETHERLANDS.north &&
		lng >= NETHERLANDS.west &&
		lng <= NETHERLANDS.east
	);
}

/** The suggestion's dashboard message, readable on its own. */
export function missingCourseMessage(club: string, { lat, lng }: LatLng) {
	return `Missing course: ${club} (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
}

/** JPEG or PNG, from the file's first bytes; null for anything else. */
export function sniffImageType(bytes: Uint8Array): string | null {
	if (
		bytes.length >= 3 &&
		bytes[0] === 0xff &&
		bytes[1] === 0xd8 &&
		bytes[2] === 0xff
	) {
		return "image/jpeg";
	}
	const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
	if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) {
		return "image/png";
	}
	return null;
}

/** The upload route on the deployment's HTTP actions host. */
export const SUGGESTION_PHOTO_PATH = "/suggestions/photo";

/** The owner-only download path of one suggestion photo. */
export function suggestionPhotoDownloadPath(photoId: string) {
	return `${SUGGESTION_PHOTO_PATH}/${photoId}`;
}

/**
 * The HTTP actions host of a Convex deployment, from its client URL:
 * `https://x.convex.cloud` → `https://x.convex.site`; a local backend
 * (`http://127.0.0.1:3210`) serves them one port up.
 */
export function convexSiteUrl(convexUrl: string): string {
	// No URL global here: core is typed without DOM or Node.
	const match = /^(https?:\/\/)([^/:]+)(?::(\d+))?/.exec(convexUrl);
	if (!match) throw new Error(`Not a Convex URL: ${convexUrl}`);
	const [, scheme, host, port] = match;
	if (host.endsWith(".convex.cloud"))
		return `${scheme}${host.replace(/\.convex\.cloud$/, ".convex.site")}`;
	return port ? `${scheme}${host}:${Number(port) + 1}` : `${scheme}${host}`;
}
