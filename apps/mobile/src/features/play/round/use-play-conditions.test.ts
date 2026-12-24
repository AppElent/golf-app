import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
	resetPlayConditionsForTests,
	usePlayConditions,
	usePlaysLikeSetting,
} from "./use-play-conditions";

const tee = { lat: 52, lng: 5.9 };
const green = { lat: 52.004, lng: 5.9 };
const hole = { key: "h1", holeLine: [tee, green], green };

const fetchMock = jest.fn();
const answer = (body: unknown, ok = true) =>
	Promise.resolve({ ok, json: async () => body });

function respond({ heightsOk = true, windOk = true } = {}) {
	fetchMock.mockImplementation((url: string) => {
		if (url.includes("/elevation")) {
			const count = /latitude=([^&]*)/.exec(url)?.[1]?.split(",").length ?? 0;
			return answer({ elevation: Array(count).fill(4) }, heightsOk);
		}
		return answer(
			{ current: { wind_speed_10m: 5, wind_direction_10m: 200 } },
			windOk,
		);
	});
}

beforeEach(() => {
	resetPlayConditionsForTests();
	fetchMock.mockReset();
	global.fetch = fetchMock as unknown as typeof fetch;
});

describe("usePlayConditions", () => {
	it("loads the hole's heights and the wind, once per hole", async () => {
		respond();
		const { result, rerender } = await renderHook(
			({ on }: { on: boolean }) => usePlayConditions(hole, on),
			{ initialProps: { on: true } },
		);
		await waitFor(() => expect(result.current.wind).not.toBeNull());
		expect(result.current.wind).toEqual({ speedMs: 5, fromDegrees: 200 });
		expect(
			result.current.samples?.every((s: { meters: number }) => s.meters === 4),
		).toBe(true);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		// Only course points: the URLs carry no player position.
		for (const [url] of fetchMock.mock.calls) {
			expect(url).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\//);
		}

		await renderHook(() => usePlayConditions(hole, true));
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

		await rerender({ on: false });
		expect(result.current).toEqual({ samples: null, wind: null });
	});

	it("asks nothing when off or without a map", async () => {
		await renderHook(() => usePlayConditions(hole, false));
		await renderHook(() => usePlayConditions(null, true));
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("keeps the wind when the heights fail, and tries them again later", async () => {
		respond({ heightsOk: false });
		const { result } = await renderHook(() => usePlayConditions(hole, true));
		await waitFor(() => expect(result.current.wind).not.toBeNull());
		expect(result.current.samples).toBeNull();

		respond();
		const again = await renderHook(() =>
			usePlayConditions({ ...hole, key: "h1" }, true),
		);
		await waitFor(() => expect(again.result.current.samples).not.toBeNull());
	});
});

jest.mock("../../../prefs/local-preference", () => {
	const store = new Map<string, string>();
	return {
		PREFERENCE_KEYS: { playsLike: "fairway:plays-like" },
		readPreference: (key: string) => store.get(key) ?? null,
		writePreference: (key: string, value: string) => {
			store.set(key, value);
			return true;
		},
	};
});

describe("usePlaysLikeSetting", () => {
	it("is on until turned off, and remembers it", async () => {
		const first = await renderHook(() => usePlaysLikeSetting());
		expect(first.result.current.playsLikeOn).toBe(true);
		await act(() => first.result.current.setPlaysLikeOn(false));
		expect(first.result.current.playsLikeOn).toBe(false);
		const second = await renderHook(() => usePlaysLikeSetting());
		expect(second.result.current.playsLikeOn).toBe(false);
	});
});
