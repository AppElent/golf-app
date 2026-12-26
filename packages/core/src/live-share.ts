// A round's live link (APP-1249): `https://<web>/r/<token>` shows the round
// read-only to anyone with the link. Pure data and string helpers: no
// imports beyond core, so it runs on web, Worker, Convex, and Hermes.
import { FAIRWAY_WEB_URL } from "./web-app";

/** 16 random bytes as 32 lowercase hex characters: 128 bits. */
export function shareTokenFromBytes(bytes: ArrayLike<number>): string {
	if (bytes.length < 16) throw new Error("A share token needs 16 bytes.");
	let token = "";
	for (let i = 0; i < 16; i++) token += bytes[i].toString(16).padStart(2, "0");
	return token;
}

export function isShareToken(text: string): boolean {
	return /^[0-9a-f]{32}$/.test(text);
}

/** The public page for a token, on the given web host. */
export function liveShareUrl(token: string, base = FAIRWAY_WEB_URL): string {
	return `${base.replace(/\/+$/, "")}/r/${token}`;
}

/**
 * A player's initials, as the live page shows them unless the owner turns
 * names on: the first letter of the first and the last word ("Eric de
 * Jong" → "EJ"), one letter for one word. Empty for an empty name.
 */
export function initials(name: string): string {
	const words = name
		.trim()
		.split(/\s+/)
		.filter((w) => /\p{L}|\p{N}/u.test(w));
	if (words.length === 0) return "";
	const first = (w: string) =>
		(w.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toLocaleUpperCase();
	return words.length === 1
		? first(words[0])
		: first(words[0]) + first(words[words.length - 1]);
}

/**
 * Every player's label on the live page: initials by default, numbered when
 * two players share them ("EJ", "EJ 2"), the name when names are on. An empty
 * result means "no name": the page writes "Player N" in its own language.
 */
export function playerLabels(
	names: readonly string[],
	showNames: boolean,
): string[] {
	if (showNames) return names.map((n) => n.trim());
	const labels = names.map(initials);
	const seen = new Map<string, number>();
	return labels.map((label) => {
		if (!label) return label;
		const count = (seen.get(label) ?? 0) + 1;
		seen.set(label, count);
		return count === 1 ? label : `${label} ${count}`;
	});
}
