import {
	MAX_SUGGESTION_PHOTO_BYTES,
	SUGGESTION_PHOTO_PATH,
	sniffImageType,
} from "@fairway/core/course-suggestion";
import { httpRouter } from "convex/server";
import { ConvexError } from "convex/values";
import { Webhook } from "svix";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { getIdentity } from "./lib";

/**
 * Clerk webhooks. All AppElent apps share one Clerk login, so a login deleted
 * anywhere (another app, the Clerk dashboard) arrives here as `user.deleted`,
 * and Fairway deletes that person's data with the same purge as in-app
 * deletion (`account.purgeDeletedUser`). Svix signs every delivery with
 * `CLERK_WEBHOOK_SECRET`; anything unsigned or badly signed is refused before
 * any work. Other event types are acknowledged and ignored.
 */
const clerkWebhook = httpAction(async (ctx, request) => {
	const secret = process.env.CLERK_WEBHOOK_SECRET;
	if (!secret) {
		console.error("CLERK_WEBHOOK_SECRET is not set; refusing Clerk webhook.");
		return new Response("Webhook not configured", { status: 500 });
	}
	const payload = await request.text();
	try {
		// Throws on a missing, wrong or stale (over five minutes) signature.
		new Webhook(secret).verify(payload, {
			"svix-id": request.headers.get("svix-id") ?? "",
			"svix-timestamp": request.headers.get("svix-timestamp") ?? "",
			"svix-signature": request.headers.get("svix-signature") ?? "",
		});
	} catch {
		return new Response("Invalid signature", { status: 401 });
	}
	let event: unknown;
	try {
		event = JSON.parse(payload);
	} catch {
		return new Response("Invalid payload", { status: 400 });
	}
	const subject = deletedUserId(event);
	if (subject) {
		await ctx.runMutation(internal.account.purgeDeletedUser, { subject });
	}
	return new Response(null, { status: 200 });
});

/** The Clerk user id of a `user.deleted` event, or null for anything else. */
function deletedUserId(event: unknown): string | null {
	if (typeof event !== "object" || event === null) return null;
	const { type, data } = event as { type?: unknown; data?: { id?: unknown } };
	if (type !== "user.deleted") return null;
	const id = data?.id;
	return typeof id === "string" && id.length > 0 ? id : null;
}

/** A client UUID: what the phone sends as `uploadKey`. */
const UPLOAD_KEY = /^[A-Za-z0-9-]{8,64}$/;

function json(body: unknown, status: number, headers: HeadersInit = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", ...headers },
	});
}

/**
 * The body, read as a stream and cut off past `limit` bytes: a declared
 * `Content-Length` is checked first but never trusted. Null when too large.
 */
async function readLimited(
	request: Request,
	limit: number,
): Promise<Uint8Array | null> {
	const declared = Number(request.headers.get("Content-Length") ?? "0");
	if (declared > limit) return null;
	const reader = request.body?.getReader();
	if (!reader) return new Uint8Array();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > limit) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let at = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, at);
		at += chunk.byteLength;
	}
	return bytes;
}

/**
 * `POST /suggestions/photo?key=<uploadKey>` (APP-2064): a signed-in user's
 * scorecard photo for a "Course not listed?" suggestion, sent by the phone
 * with its Clerk token. Refuses anything over 3 MB or not a JPEG or PNG, then
 * stores it with its owner in one transaction (`suggestionPhotos.store`).
 * Answers `{ photoId }`; a retry with the same key answers the same id.
 */
const uploadSuggestionPhoto = httpAction(async (ctx, request) => {
	let userId: string | undefined;
	try {
		userId = (await getIdentity(ctx))?.subject;
	} catch {
		userId = undefined;
	}
	if (!userId) return json({ code: "unauthenticated" }, 401);
	const uploadKey = new URL(request.url).searchParams.get("key") ?? "";
	if (!UPLOAD_KEY.test(uploadKey)) return json({ code: "invalidKey" }, 400);
	const bytes = await readLimited(request, MAX_SUGGESTION_PHOTO_BYTES);
	if (!bytes) return json({ code: "suggestionPhoto" }, 413);
	const contentType = sniffImageType(bytes);
	if (!contentType) return json({ code: "suggestionPhoto" }, 415);
	try {
		const photoId = await ctx.runMutation(internal.suggestionPhotos.store, {
			userId,
			uploadKey,
			bytes: bytes.buffer.slice(
				bytes.byteOffset,
				bytes.byteOffset + bytes.byteLength,
			) as ArrayBuffer,
			contentType,
		});
		return json({ photoId }, 200);
	} catch (error) {
		if (error instanceof ConvexError) {
			const code = (error.data as { code?: string }).code ?? "refused";
			return json({ code }, 409);
		}
		throw error;
	}
});

/** The web export reads photos cross-origin with a bearer token, no cookies. */
const DOWNLOAD_CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Methods": "GET, OPTIONS",
	"Access-Control-Allow-Headers": "Authorization",
	"Access-Control-Max-Age": "86400",
};

/**
 * `GET /suggestions/photo/<suggestionPhotoId>` (APP-2064): the photo, for
 * its owner only, so every data-export client can put it in the file. No
 * public URL exists for it. 404 for anyone else and for a handled one.
 */
const downloadSuggestionPhoto = httpAction(async (ctx, request) => {
	let userId: string | undefined;
	try {
		userId = (await getIdentity(ctx))?.subject;
	} catch {
		userId = undefined;
	}
	if (!userId) return json({ code: "unauthenticated" }, 401, DOWNLOAD_CORS);
	const photoId = new URL(request.url).pathname.slice(
		`${SUGGESTION_PHOTO_PATH}/`.length,
	);
	const photo = await ctx.runQuery(internal.suggestionPhotos.forDownload, {
		userId,
		photoId,
	});
	const blob = photo ? await ctx.storage.get(photo.storageId) : null;
	if (!photo || !blob) return json({ code: "notFound" }, 404, DOWNLOAD_CORS);
	return new Response(blob, {
		status: 200,
		headers: {
			"Content-Type": photo.contentType,
			"Cache-Control": "private, no-store",
			...DOWNLOAD_CORS,
		},
	});
});

const downloadPreflight = httpAction(
	async () => new Response(null, { status: 204, headers: DOWNLOAD_CORS }),
);

const http = httpRouter();

http.route({ path: "/clerk/webhook", method: "POST", handler: clerkWebhook });
http.route({
	path: SUGGESTION_PHOTO_PATH,
	method: "POST",
	handler: uploadSuggestionPhoto,
});
http.route({
	pathPrefix: `${SUGGESTION_PHOTO_PATH}/`,
	method: "GET",
	handler: downloadSuggestionPhoto,
});
http.route({
	pathPrefix: `${SUGGESTION_PHOTO_PATH}/`,
	method: "OPTIONS",
	handler: downloadPreflight,
});

export default http;
