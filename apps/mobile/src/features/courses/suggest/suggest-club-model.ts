import { isConvexError } from "@fairway/core/convex-failures";
import {
	MAX_SUGGESTION_PHOTO_BYTES,
	type MissingCourseError,
	SUGGESTION_PHOTO_PATH,
} from "@fairway/core/course-suggestion";
import type { LatLng } from "@fairway/core/geo";

/** The draft "Course not listed?" sends (designs/catalog/course-not-listed_final.md). */
export interface ClubDraft {
	club: string;
	/** The map's centre, under the fixed pin. */
	location: LatLng;
	/** Set once the user moved the map. */
	moved: boolean;
	photo: { uri: string; uploadKey: string } | null;
}

/** A draft worth asking about before it is thrown away. */
export function isDirty(draft: ClubDraft, initialClub: string) {
	return (
		draft.club.trim() !== initialClub.trim() ||
		draft.moved ||
		draft.photo !== null
	);
}

/** Send is on once the club has a name; the server checks the rest. */
export function canSend(draft: ClubDraft) {
	const club = draft.club.trim();
	return club.length > 0 && club.length <= 80;
}

const CODES: readonly MissingCourseError[] = [
	"suggestionClub",
	"suggestionLocation",
	"suggestionLimit",
	"suggestionPhoto",
];

/** The refusal code of a `ConvexError` or an upload answer, else null. */
export function refusalCode(error: unknown): MissingCourseError | null {
	const data =
		error instanceof PhotoRefused
			? { code: error.code }
			: isConvexError(error)
				? error.data
				: null;
	const code =
		typeof data === "object" && data !== null && "code" in data
			? data.code
			: null;
	return CODES.includes(code as MissingCourseError)
		? (code as MissingCourseError)
		: null;
}

/** The upload route refused the photo with a code (limit, size, type). */
export class PhotoRefused extends Error {
	constructor(readonly code: string) {
		super(`Photo refused: ${code}`);
	}
}

/**
 * Upload a resized JPEG to `POST /suggestions/photo` with its retry key;
 * answers the `suggestionPhotos` id. A retry with the same key returns the
 * same id, so a lost response costs nothing.
 */
export async function uploadPhoto({
	siteUrl,
	token,
	uploadKey,
	body,
	signal,
	fetchImpl = fetch,
}: {
	siteUrl: string;
	token: string;
	uploadKey: string;
	body: Blob | ArrayBuffer;
	/** Aborts the upload, as the send's deadline does. */
	signal?: AbortSignal;
	fetchImpl?: typeof fetch;
}): Promise<string> {
	const size = body instanceof Blob ? body.size : body.byteLength;
	if (size > MAX_SUGGESTION_PHOTO_BYTES)
		throw new PhotoRefused("suggestionPhoto");
	const response = await fetchImpl(
		`${siteUrl}${SUGGESTION_PHOTO_PATH}?key=${encodeURIComponent(uploadKey)}`,
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "image/jpeg",
			},
			body,
			signal,
		},
	);
	const json = (await response.json().catch(() => ({}))) as {
		photoId?: string;
		code?: string;
	};
	if (response.ok && json.photoId) return json.photoId;
	if (json.code && response.status >= 400 && response.status < 500) {
		throw new PhotoRefused(json.code);
	}
	throw new Error(`Upload failed: ${response.status}`);
}
