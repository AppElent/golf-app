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
		({
			currentIndex = 4,
			...props
		}: {
			currentIndex?: number;
			holeIndex: number;
			position: LatLng | null;
		}) =>
			usePreview({
				currentIndex,
				current: hole(currentIndex),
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

	it("keeps previewing on the next tap while GPS is gone", async () => {
		const { play, result, rerender } = await browse(on(4));
		await rerender({ holeIndex: 5, position: null });
		await rerender({ holeIndex: 6, position: null });
		await rerender({ holeIndex: 7, position: null });
		expect(result.current).toBe(true);
		expect(play).not.toHaveBeenCalled();
		// With a fix again, the next tap decides from it.
		await rerender({ holeIndex: 8, position: on(8) });
		expect(result.current).toBe(false);
		expect(play.mock.calls).toEqual([[8]]);
	});

	it("ends the preview back on the hole in play, also without GPS", async () => {
		const { play, result, rerender } = await browse(on(4));
		await rerender({ holeIndex: 4, position: null });
		expect(result.current).toBe(false);
		await rerender({ holeIndex: 5, position: null });
		expect(result.current).toBe(false);
		expect(play.mock.calls).toEqual([[5]]);
	});

	it("ends the preview when the hole in play changes", async () => {
		const { play, result, rerender } = await browse(on(4));
		await rerender({ currentIndex: 7, holeIndex: 7, position: null });
		expect(result.current).toBe(false);
		await rerender({ currentIndex: 7, holeIndex: 8, position: null });
		expect(result.current).toBe(false);
		expect(play.mock.calls).toEqual([[8]]);
	});

	it("does not carry a preview over to another hole in play", async () => {
		const { play, result, rerender } = await browse(on(4));
		// The hole in play and the shown hole change in the same render.
		await rerender({ currentIndex: 7, holeIndex: 6, position: null });
		expect(result.current).toBe(false);
		expect(play.mock.calls).toEqual([[6]]);
	});

	it("plays the hole you go to without GPS, or in simulation", async () => {
		expect((await browse(null)).play.mock.calls).toEqual([[5]]);
		expect((await browse(on(4), false)).play.mock.calls).toEqual([[5]]);
	});
});
