import type { LatLng } from "@fairway/core/geo";
import { renderHook } from "@testing-library/react-native";
import { usePreview } from "./use-preview";

/** Holes 1 km apart, each 400 m long to the north. */
const hole = (index: number) => {
	const tee = { lat: 52, lng: 5 + index * 0.015 };
	const green = { lat: 52.0036, lng: tee.lng };
	return {
		anchors: { tee, green, greenRing: null, spanMeters: 400 },
		geometry: { holeLine: [tee, green] },
	};
};
const on = (index: number): LatLng => ({
	lat: 52.001,
	lng: 5 + index * 0.015,
});

async function browse(position: LatLng | null, enabled = true) {
	const play = jest.fn();
	const { result, rerender } = await renderHook(
		(props: { holeIndex: number; position: LatLng | null }) =>
			usePreview({
				currentIndex: 4,
				current: hole(4),
				shown: hole(props.holeIndex),
				enabled,
				play,
				...props,
			}),
		{ initialProps: { holeIndex: 4, position } },
	);
	await rerender({ holeIndex: 5, position });
	return { play, result, rerender };
}

describe("usePreview", () => {
	it("stays a preview when GPS drops out and comes back", async () => {
		const { play, result, rerender } = await browse(on(4));
		expect(result.current).toBe(true);
		await rerender({ holeIndex: 5, position: null });
		expect(result.current).toBe(true);
		await rerender({ holeIndex: 5, position: on(4) });
		expect(result.current).toBe(true);
		expect(play).not.toHaveBeenCalled();
	});

	it("stays a preview on a fix somewhere else", async () => {
		const { play, result, rerender } = await browse(on(4));
		await rerender({ holeIndex: 5, position: on(9) });
		await rerender({ holeIndex: 5, position: on(5) });
		expect(result.current).toBe(true);
		expect(play).not.toHaveBeenCalled();
	});

	it("decides again on the next tap", async () => {
		const { play, result, rerender } = await browse(on(4));
		await rerender({ holeIndex: 4, position: on(4) });
		expect(result.current).toBe(false);
		await rerender({ holeIndex: 5, position: on(5) });
		expect(play.mock.calls).toEqual([[5]]);
	});

	it("plays the hole you go to without GPS, or in simulation", async () => {
		expect((await browse(null)).play.mock.calls).toEqual([[5]]);
		expect((await browse(on(4), false)).play.mock.calls).toEqual([[5]]);
	});
});
