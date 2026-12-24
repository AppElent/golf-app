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
		// Only course points: the wind at the green, heights on the hole's grid.
		const urls = fetchMock.mock.calls.map(([url]) => url as string);
		for (const url of urls) {
			expect(url).toMatch(/^https:\/\/api\.open-meteo\.com\/v1\//);
		}
		const windUrl = urls.find((u) => u.includes("/forecast"));
		expect(windUrl).toContain("latitude=52.00400&longitude=5.90000");
		const heightsUrl = urls.find((u) => u.includes("/elevation")) ?? "";
		const lats = /latitude=([^&]*)/.exec(heightsUrl)?.[1]?.split(",") ?? [];
		expect(lats.length).toBeGreaterThan(0);
		for (const lat of lats) {
			expect(Number(lat)).toBeGreaterThanOrEqual(51.999);
			expect(Number(lat)).toBeLessThanOrEqual(52.005);
		}
		const lngs = /longitude=([^&]*)/.exec(heightsUrl)?.[1]?.split(",") ?? [];
		expect(lngs).toHaveLength(lats.length);
		for (const lng of lngs) {
			expect(Number(lng)).toBeGreaterThanOrEqual(5.899);
			expect(Number(lng)).toBeLessThanOrEqual(5.901);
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

	it("gives none when the heights fail, and tries them again later", async () => {
		respond({ heightsOk: false });
		const { result } = await renderHook(() => usePlayConditions(hole, true));
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
		await act(async () => {});
		expect(result.current).toEqual({ samples: null, wind: null });

		respond();
		const again = await renderHook(() =>
			usePlayConditions({ ...hole, key: "h1" }, true),
		);
		await waitFor(() => expect(again.result.current.samples).not.toBeNull());
	});

	it("gives none when the wind fails", async () => {
		respond({ windOk: false });
		const { result } = await renderHook(() => usePlayConditions(hole, true));
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
		await act(async () => {});
		expect(result.current).toEqual({ samples: null, wind: null });
	});

	it("asks for the wind again when it goes stale", async () => {
		jest.useFakeTimers();
		try {
			respond();
			const { result } = await renderHook(() => usePlayConditions(hole, true));
			await waitFor(() => expect(result.current.wind).not.toBeNull());
			expect(fetchMock).toHaveBeenCalledTimes(2);
			await act(async () => {
				jest.advanceTimersByTime(15 * 60 * 1000 + 1);
			});
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
			expect(String(fetchMock.mock.calls[2]?.[0])).toContain("/forecast");
		} finally {
			jest.useRealTimers();
		}
	});

	it("refreshes on the shown square's own clock after a square change", async () => {
		jest.useFakeTimers();
		const minutes = (n: number) => n * 60 * 1000;
		const forecasts = () =>
			fetchMock.mock.calls.filter(([url]) => String(url).includes("/forecast"))
				.length;
		try {
			respond();
			const far = { lat: 52.1, lng: 6 };
			const other = {
				key: "h2",
				holeLine: [{ lat: 52.096, lng: 6 }, far],
				green: far,
			};
			const { result, rerender } = await renderHook(
				({ h }: { h: typeof hole }) => usePlayConditions(h, true),
				{ initialProps: { h: hole } },
			);
			await waitFor(() => expect(result.current.wind).not.toBeNull());
			await act(async () => {
				jest.advanceTimersByTime(minutes(5));
			});
			await rerender({ h: other });
			await waitFor(() => expect(forecasts()).toBe(2));
			// Minute 15: the first square would be stale, the shown one is not.
			await act(async () => {
				jest.advanceTimersByTime(minutes(10) + 1);
			});
			expect(forecasts()).toBe(2);
			// Minute 20: the shown square goes stale.
			await act(async () => {
				jest.advanceTimersByTime(minutes(5));
			});
			await waitFor(() => expect(forecasts()).toBe(3));
		} finally {
			jest.useRealTimers();
		}
	});

	it("forgets the conditions while off, so a return shows nothing stale", async () => {
		respond();
		const { result, rerender } = await renderHook(
			({ on }: { on: boolean }) => usePlayConditions(hole, on),
			{ initialProps: { on: true } },
		);
		await waitFor(() => expect(result.current.wind).not.toBeNull());
		resetPlayConditionsForTests();
		await rerender({ on: false });
		const pending: Array<() => void> = [];
		fetchMock.mockImplementation(
			() =>
				new Promise((_, reject) => {
					pending.push(() => reject(new Error("later")));
				}),
		);
		await rerender({ on: true });
		expect(result.current).toEqual({ samples: null, wind: null });
		await act(async () => {
			for (const fail of pending) fail();
		});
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
