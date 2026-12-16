import { distanceValue, metersToYards, type Units } from "@fairway/core/format";

type ParsedCarry = { ok: true; value: number } | { ok: false };

/** Keep exact stored metres when a rounded display value is unchanged. */
export function parseCarry(
	text: string,
	units: Units = "m",
	original?: number,
): ParsedCarry {
	const trimmed = text.trim();
	if (!/^\d{1,3}$/.test(trimmed)) return { ok: false };
	if (
		original !== undefined &&
		String(Number(trimmed)) === distanceValue(original, units)
	)
		return { ok: true, value: original };
	const value = Number(trimmed) / (units === "yd" ? metersToYards(1) : 1);
	return value > 0 && value <= 400 ? { ok: true, value } : { ok: false };
}
