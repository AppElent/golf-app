const patterns = [
	["driver", /^(driver|dr|1w)$/],
	["wood", /^(wood|hout|houten)\d?$|^\dw$/],
	["hybrid", /^(hybrid|hybride|rescue)\d?$|^\dh$/],
	["iron", /^(ijzer|iron)\d?$|^\di$/],
	["wedge", /^(pw|gw|sw|lw|aw|wedge|(sand|gap|pitching|lob)wedge|[456]\d°)$/],
	["putter", /^(putter|pt)$/],
] as const;

export type ClubKind = (typeof patterns)[number][0] | "other";

/** Prefer the full name, then allow a nickname after a recognised prefix. */
export function clubKind(name: string): ClubKind | null {
	const trimmed = name.trim().toLowerCase();
	if (!trimmed) return null;
	const words = trimmed.split(/[\s-]+/);
	for (const candidate of [
		words.join(""),
		words.slice(0, 2).join(""),
		words[0],
	]) {
		const match = patterns.find(([, pattern]) => pattern.test(candidate));
		if (match) return match[0];
	}
	return "other";
}
