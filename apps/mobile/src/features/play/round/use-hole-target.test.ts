import type { LatLng } from "@fairway/core/geo";
import { act, renderHook } from "@testing-library/react-native";
import { useHoleTarget } from "./use-hole-target";

const tee = { lat: 52, lng: 5.9 };
const green = { lat: 52.004, lng: 5.9 }; // ~445 m
const anchors = { tee, green, greenRing: null, spanMeters: 445 };
const bag = [{ name: "Driver", carryMeters: 230 }];
const layUp = 52 + 230 / 111_195;

async function target() {
	const { result, rerender } = await renderHook(
		(props: { holeKey: string; player: LatLng; greenView: boolean }) =>
			useHoleTarget({
				anchors,
				holeLine: undefined,
				fix: props.player,
				bag,
				...props,
			}),
		{ initialProps: { holeKey: "1", player: tee, greenView: false } },
	);
	return { result, rerender };
}

describe("useHoleTarget", () => {
	it("goes back to its default on reset and on a new hole", async () => {
		const { result, rerender } = await target();
		expect(result.current.target?.lat).toBeCloseTo(layUp, 4);
		expect(result.current.moved).toBe(false);

		await act(async () => result.current.setTarget(green));
		expect(result.current.moved).toBe(true);
		await act(async () => result.current.reset());
		expect(result.current.target?.lat).toBeCloseTo(layUp, 4);
		expect(result.current.moved).toBe(false);

		await act(async () => result.current.setTarget(green));
		await rerender({ holeKey: "2", player: tee, greenView: false });
		expect(result.current.moved).toBe(false);
	});

	it("stays on the green in green view after a shot and on reset", async () => {
		const { result, rerender } = await target();
		await rerender({ holeKey: "1", player: tee, greenView: true });
		await act(async () => result.current.aimFrom(tee));
		expect(result.current.target).toEqual(green);
		expect(result.current.moved).toBe(false);

		await act(async () => result.current.setTarget(tee));
		await act(async () => result.current.reset());
		expect(result.current.target).toEqual(green);

		// Out of green view the lay-up is the default again.
		await rerender({ holeKey: "1", player: tee, greenView: false });
		expect(result.current.moved).toBe(true);
	});

	it("resets once you walk past it", async () => {
		const { result, rerender } = await target();
		const past = { lat: 52.0025, lng: 5.9 };
		await rerender({ holeKey: "1", player: past, greenView: false });
		expect(result.current.target).toEqual(green);
	});
});

it("keeps automatic and manual lay-ups but follows a moved flag when aimed at it", async () => {
	const { result } = await target();
	const back = { ...green, lat: 52.0041 };
	await act(async () => result.current.changePin(back));
	expect(result.current.target?.lat).toBeCloseTo(layUp, 4);
	expect(result.current.moved).toBe(false);
	const water = { ...tee, lat: 52.001 };
	await act(async () => result.current.setTarget(water));
	await act(async () => result.current.changePin(back));
	expect(result.current.target).toEqual(water);
	await act(async () => result.current.setTarget(green));
	await act(async () => result.current.changePin(back));
	expect(result.current.target).toEqual(back);
});
