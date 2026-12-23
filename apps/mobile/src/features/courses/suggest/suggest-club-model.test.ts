import { ConvexError } from "convex/values";
import {
	type ClubDraft,
	canSend,
	isDirty,
	PhotoRefused,
	refusalCode,
	uploadPhoto,
} from "./suggest-club-model";

const draft = (patch: Partial<ClubDraft> = {}): ClubDraft => ({
	club: "",
	location: { lat: 52.2, lng: 5.3 },
	moved: false,
	photo: null,
	...patch,
});

it("is dirty after a changed club, a moved map or a photo", () => {
	expect(isDirty(draft(), "")).toBe(false);
	expect(isDirty(draft({ club: "Noordwijk" }), "Noordwijk")).toBe(false);
	expect(isDirty(draft({ club: "Noordwijkse" }), "Noordwijk")).toBe(true);
	expect(isDirty(draft({ moved: true }), "")).toBe(true);
	expect(isDirty(draft({ photo: { uri: "f", uploadKey: "k" } }), "")).toBe(
		true,
	);
});

it("sends once the club has a name of at most 80 characters", () => {
	expect(canSend(draft({ club: "  " }))).toBe(false);
	expect(canSend(draft({ club: "GC" }))).toBe(true);
	expect(canSend(draft({ club: "x".repeat(81) }))).toBe(false);
});

it("reads the refusal code of the mutation and of the upload", () => {
	expect(refusalCode(new ConvexError({ code: "suggestionLocation" }))).toBe(
		"suggestionLocation",
	);
	expect(refusalCode(new PhotoRefused("suggestionLimit"))).toBe(
		"suggestionLimit",
	);
	expect(refusalCode(new ConvexError({ code: "other" }))).toBeNull();
	expect(refusalCode(new Error("offline"))).toBeNull();
});

describe("uploadPhoto", () => {
	const body = new ArrayBuffer(4);
	const answer = (status: number, json: unknown) =>
		jest.fn(async () => ({
			ok: status >= 200 && status < 300,
			status,
			json: async () => json,
		})) as unknown as typeof fetch;

	it("posts the photo with its key and token and returns the id", async () => {
		const fetchImpl = answer(200, { photoId: "p1" });
		await expect(
			uploadPhoto({
				siteUrl: "https://x.convex.site",
				token: "tok",
				uploadKey: "key-1",
				body,
				fetchImpl,
			}),
		).resolves.toBe("p1");
		expect(fetchImpl).toHaveBeenCalledWith(
			"https://x.convex.site/suggestions/photo?key=key-1",
			{
				method: "POST",
				headers: { Authorization: "Bearer tok", "Content-Type": "image/jpeg" },
				body,
			},
		);
	});

	it("turns a refusal into its code and anything else into a failure", async () => {
		const args = { siteUrl: "s", token: "t", uploadKey: "k", body };
		await expect(
			uploadPhoto({
				...args,
				fetchImpl: answer(409, { code: "suggestionLimit" }),
			}),
		).rejects.toBeInstanceOf(PhotoRefused);
		await expect(
			uploadPhoto({ ...args, fetchImpl: answer(502, {}) }),
		).rejects.toThrow("Upload failed: 502");
		await expect(
			uploadPhoto({ ...args, body: new ArrayBuffer(3 * 1024 * 1024 + 1) }),
		).rejects.toBeInstanceOf(PhotoRefused);
	});
});
