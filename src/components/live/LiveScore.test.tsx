import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const KEY = "0123456789abcdef0123456789abcdef";

const mocks = vi.hoisted(() => ({
	competition: undefined as unknown,
	flight: undefined as unknown,
	save: vi.fn(),
	navigate: vi.fn(),
	connected: true,
	listeners: new Set<() => void>(),
	shouldBlock: (() => false) as () => boolean,
}));
vi.mock("convex/react", () => ({
	useQuery: (ref: unknown, args: unknown) => {
		if (args === "skip") return undefined;
		const name = getFunctionName(ref as never);
		if (name === "competitions:live") return mocks.competition;
		if (name === "competitions:myFlight") return mocks.flight;
		return undefined;
	},
	useMutation: () =>
		Object.assign((args: unknown) => mocks.save(args), {
			withOptimisticUpdate() {
				return (args: unknown) => mocks.save(args);
			},
		}),
	useConvex: () => ({
		connectionState: () => ({
			hasEverConnected: true,
			isWebSocketConnected: mocks.connected,
		}),
		subscribeToConnectionState: (listener: () => void) => {
			mocks.listeners.add(listener);
			return () => mocks.listeners.delete(listener);
		},
	}),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({
		children,
		onClick,
	}: {
		children: React.ReactNode;
		onClick?: (e: React.MouseEvent) => void;
	}) => (
		<a
			href="/"
			onClick={(e) => {
				onClick?.(e);
				e.preventDefault();
			}}
		>
			{children}
		</a>
	),
	useNavigate: () => mocks.navigate,
	useBlocker: (opts: { shouldBlockFn: () => boolean }) => {
		mocks.shouldBlock = opts.shouldBlockFn;
		return { status: "idle" };
	},
}));

import { holeChanges, LiveScore, recordFailure, withFailed } from "./LiveScore";

// This jsdom build has no Web Storage; the card only needs get/set/remove.
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k),
	clear: () => store.clear(),
});

const flight = (results: [Array<number | null>, Array<number | null>]) => ({
	number: 1,
	startHoleIndex: 0,
	players: [
		{ name: "Anna", tee: 0, playingHandicap: 0, results: results[0] },
		{ name: "Bas", tee: 0, playingHandicap: 0, results: results[1] },
	],
});

const competition = (overrides: Record<string, unknown> = {}) => ({
	name: "Kerstcup",
	date: "2026-12-26",
	code: "K7M4QP",
	courseName: "Oude Maas",
	holes: [
		{ ref: "1", par: 4, strokeIndex: 1 },
		{ ref: "2", par: 3, strokeIndex: 2 },
	],
	tees: [{ name: "Geel", courseRating: 35, slopeRating: 125 }],
	format: "stableford",
	scoring: "gross",
	signupOpen: true,
	finished: false,
	flights: [],
	...overrides,
});

beforeEach(() => {
	vi.clearAllMocks();
	mocks.connected = true;
	mocks.listeners.clear();
	localStorage.setItem("fairway.live.K7M4QP", KEY);
	// Hole 1 is in, so the card opens on hole 2: the last one.
	mocks.flight = flight([
		[4, null],
		[5, null],
	]);
	mocks.competition = competition({ flights: [mocks.flight] });
});
afterEach(() => {
	cleanup();
	localStorage.clear();
});

const open = async () => {
	const view = render(<LiveScore code="K7M4QP" fresh={false} />);
	await act(async () => {});
	return view;
};

it("shows a finished competition instead of an editable card", async () => {
	mocks.competition = competition({ finished: true, flights: [mocks.flight] });
	await open();
	expect(
		screen.getByText("The organiser has finished the competition."),
	).toBeTruthy();
	expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
});

it("stays on the last hole when its save fails, with a retry", async () => {
	mocks.save.mockRejectedValueOnce(new Error("offline"));
	await open();
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	expect(mocks.navigate).not.toHaveBeenCalled();
	expect(screen.getByRole("alert").textContent).toContain("Hole 2");

	mocks.save.mockResolvedValueOnce(null);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Try again" })),
	);
	expect(screen.queryByRole("alert")).toBeNull();
});

it("goes to the leaderboard once the last hole is saved", async () => {
	mocks.save.mockResolvedValueOnce(null);
	await open();
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	expect(mocks.navigate).toHaveBeenCalledWith({
		to: "/live/$code",
		params: { code: "K7M4QP" },
	});
});

it("sends what the scorer changed, and an untouched par only as a fill", async () => {
	mocks.save.mockResolvedValue(null);
	await open();
	fireEvent.click(
		screen.getByRole("button", { name: "More strokes for Anna" }),
	);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	expect(mocks.save).toHaveBeenCalledWith({
		code: "K7M4QP",
		key: KEY,
		holeIndex: 1,
		changes: [
			{ player: 0, result: 4 },
			{ player: 1, result: 3, ifEmpty: true },
		],
	});
});

it("never sends a saved score the scorer did not change", () => {
	// Bas had 5 when the hole opened; the organiser may have cleared it since.
	expect(holeChanges([3, 5], new Set([0]), new Set())).toEqual([
		{ player: 0, result: 3 },
	]);
});

it("locks the card until the last save and every earlier one settle", async () => {
	mocks.flight = flight([
		[null, null],
		[null, null],
	]);
	mocks.competition = competition({ flights: [mocks.flight] });
	let failFirst = (_: Error) => {};
	mocks.save
		.mockReturnValueOnce(
			new Promise((_, reject) => {
				failFirst = reject;
			}),
		)
		.mockResolvedValueOnce(null);
	await open();
	// Hole 1 goes out and hangs; hole 2 is the last.
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /go to hole 2/i })),
	);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	const more = screen.getByRole("button", {
		name: "More strokes for Anna",
	}) as HTMLButtonElement;
	expect(more.closest("fieldset")?.disabled).toBe(true);
	expect(screen.queryByText("View leaderboard")).toBeNull();
	expect(mocks.navigate).not.toHaveBeenCalled();

	await act(async () => failFirst(new Error("offline")));
	expect(mocks.navigate).not.toHaveBeenCalled();
	expect(screen.getByRole("alert").textContent).toContain("Hole 1");
	expect(more.closest("fieldset")?.disabled).toBe(false);
});

it("keeps a failed edit when the hole is saved again for another player", () => {
	expect(
		withFailed(
			[
				{ player: 0, result: 3 },
				{ player: 1, result: 5 },
			],
			[{ player: 1, result: 6 }],
		),
	).toEqual([
		{ player: 0, result: 3 },
		{ player: 1, result: 6 },
	]);
	expect(withFailed(undefined, [{ player: 0, result: 4 }])).toEqual([
		{ player: 0, result: 4 },
	]);
});

it("never lets a par that only fills a hole replace a failed score", () => {
	expect(
		withFailed(
			[{ player: 0, result: 6 }],
			[
				{ player: 0, result: 4, ifEmpty: true },
				{ player: 1, result: 5 },
			],
		),
	).toEqual([
		{ player: 0, result: 6 },
		{ player: 1, result: 5 },
	]);
	expect(
		withFailed(
			[{ player: 0, result: 4, ifEmpty: true }],
			[{ player: 0, result: 7 }],
		),
	).toEqual([{ player: 0, result: 7 }]);
});

it("keeps both of two failed saves of a hole, the newer on top", () => {
	const newest = new Map([
		[0, 2],
		[1, 1],
	]);
	// Save 2 fails first, then save 1.
	const afterTwo = recordFailure(
		undefined,
		[{ player: 0, result: 5 }],
		2,
		newest,
	);
	expect(
		recordFailure(
			afterTwo,
			[
				{ player: 0, result: 6 },
				{ player: 1, result: 4 },
			],
			1,
			newest,
		),
	).toEqual([
		{ change: { player: 0, result: 5 }, seq: 2 },
		{ change: { player: 1, result: 4 }, seq: 1 },
	]);
});

it("drops a failed score a newer save already replaced", () => {
	// Save 2 set Anna (sent, or saved); save 1 then fails.
	expect(
		recordFailure(
			undefined,
			[
				{ player: 0, result: 6 },
				{ player: 1, result: 4 },
			],
			1,
			new Map([
				[0, 2],
				[1, 1],
			]),
		),
	).toEqual([{ change: { player: 1, result: 4 }, seq: 1 }]);
});

it("unlocks the card and offers the leaderboard when the connection drops", async () => {
	let finish = (_: null) => {};
	mocks.save.mockReturnValueOnce(
		new Promise((resolve) => {
			finish = resolve;
		}),
	);
	await open();
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	const more = screen.getByRole("button", {
		name: "More strokes for Anna",
	}) as HTMLButtonElement;
	expect(more.closest("fieldset")?.disabled).toBe(true);
	expect(screen.queryByText("View leaderboard")).toBeNull();

	mocks.connected = false;
	await act(async () => {
		for (const listener of mocks.listeners) listener();
	});
	expect(more.closest("fieldset")?.disabled).toBe(false);
	expect(screen.getByText("View leaderboard")).toBeTruthy();

	// The queued save lands later: the scorer chose to stay, so no jump.
	mocks.connected = true;
	await act(async () => {
		for (const listener of mocks.listeners) listener();
		finish(null);
	});
	expect(mocks.navigate).not.toHaveBeenCalled();
});

it("saves the last hole without locking the card while offline", async () => {
	mocks.connected = false;
	mocks.save.mockReturnValue(new Promise(() => {}));
	await open();
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	const more = screen.getByRole("button", {
		name: "More strokes for Anna",
	}) as HTMLButtonElement;
	expect(mocks.save).toHaveBeenCalledTimes(1);
	expect(more.closest("fieldset")?.disabled).toBe(false);
	expect(screen.getByText("View leaderboard")).toBeTruthy();
});

it("asks before Back while a save is on its way, but lets the leaderboard link go offline", async () => {
	mocks.connected = false;
	mocks.save.mockReturnValue(new Promise(() => {}));
	await open();
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	// Sent, not landed: it may still fail, and its retry lives here.
	expect(mocks.shouldBlock()).toBe(true);
	await act(async () => fireEvent.click(screen.getByText("View leaderboard")));
	// Convex sends the queued save on reconnect, also from the leaderboard.
	expect(mocks.shouldBlock()).toBe(false);
});

it("does not retry a score a newer save of the hole replaced", async () => {
	mocks.flight = flight([
		[null, null],
		[null, null],
	]);
	mocks.competition = competition({ flights: [mocks.flight] });
	let failFirst = (_: Error) => {};
	mocks.save
		.mockReturnValueOnce(
			new Promise((_, reject) => {
				failFirst = reject;
			}),
		)
		.mockResolvedValue(null);
	await open();
	// Hole 1: Anna 5, sent and hanging; back on hole 1, Anna 6, saved.
	const anna = () =>
		screen.getByRole("button", { name: "More strokes for Anna" });
	await act(async () => fireEvent.click(anna()));
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /go to hole 2/i })),
	);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Previous hole" })),
	);
	await act(async () => fireEvent.click(anna()));
	await act(async () => fireEvent.click(anna()));
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /go to hole 2/i })),
	);
	await act(async () => failFirst(new Error("offline")));

	// Only Bas's par is left to retry; Anna's 5 would overwrite her 6.
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Try again" })),
	);
	expect(mocks.save).toHaveBeenLastCalledWith(
		expect.objectContaining({
			holeIndex: 0,
			changes: [{ player: 1, result: 4, ifEmpty: true }],
		}),
	);
});

it("sends a changed hole when the scorer moves to another one", async () => {
	mocks.flight = flight([
		[null, null],
		[null, null],
	]);
	mocks.competition = competition({ flights: [mocks.flight] });
	mocks.save.mockResolvedValue(null);
	await open();
	await act(async () =>
		fireEvent.click(
			screen.getByRole("button", { name: "More strokes for Anna" }),
		),
	);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Next hole" })),
	);
	// Only Anna: Bas's par was never confirmed.
	expect(mocks.save).toHaveBeenCalledTimes(1);
	expect(mocks.save).toHaveBeenCalledWith(
		expect.objectContaining({
			holeIndex: 0,
			changes: [{ player: 0, result: 5 }],
		}),
	);
});

it("keeps editing when the scorer taps the hole they are on", async () => {
	mocks.save.mockResolvedValue(null);
	await open();
	const anna = () =>
		screen.getByRole("button", { name: "More strokes for Anna" });
	await act(async () => fireEvent.click(anna()));
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Hole 2" })),
	);
	await act(async () => fireEvent.click(anna()));
	expect(mocks.save).not.toHaveBeenCalled();
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	expect(mocks.save).toHaveBeenCalledWith(
		expect.objectContaining({
			holeIndex: 1,
			changes: expect.arrayContaining([{ player: 0, result: 5 }]),
		}),
	);
});

it("locks the sign-up form while the flight is being registered", async () => {
	localStorage.clear();
	mocks.save.mockReturnValue(new Promise(() => {}));
	await open();
	const name = screen.getByLabelText("Name") as HTMLInputElement;
	await act(async () => fireEvent.change(name, { target: { value: "Anna" } }));
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Sign up flight" })),
	);
	expect(mocks.save).toHaveBeenCalled();
	expect(name.matches(":disabled")).toBe(true);
});

it("asks before leaving a started sign-up, not after it went through", async () => {
	localStorage.clear();
	mocks.save.mockResolvedValue({ key: "flightkey" });
	await open();
	expect(mocks.shouldBlock()).toBe(false);
	const name = screen.getByLabelText("Name") as HTMLInputElement;
	await act(async () => fireEvent.change(name, { target: { value: "Anna" } }));
	expect(mocks.shouldBlock()).toBe(true);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Sign up flight" })),
	);
	expect(mocks.navigate).toHaveBeenCalled();
	expect(mocks.shouldBlock()).toBe(false);
});

it("asks before Back drops changed strokes, not when they were sent", async () => {
	mocks.save.mockResolvedValue(null);
	await open();
	expect(mocks.shouldBlock()).toBe(false);
	await act(async () =>
		fireEvent.click(
			screen.getByRole("button", { name: "More strokes for Anna" }),
		),
	);
	expect(mocks.shouldBlock()).toBe(true);
	let blockedOnLeave: boolean | null = null;
	mocks.navigate.mockImplementationOnce(() => {
		blockedOnLeave = mocks.shouldBlock();
	});
	await act(async () => fireEvent.click(screen.getByText("View leaderboard")));
	expect(blockedOnLeave).toBe(false);
});

it("sends a changed hole when the scorer opens the leaderboard", async () => {
	mocks.save.mockResolvedValue(null);
	await open();
	await act(async () =>
		fireEvent.click(
			screen.getByRole("button", { name: "More strokes for Anna" }),
		),
	);
	await act(async () => fireEvent.click(screen.getByText("View leaderboard")));
	expect(mocks.save).toHaveBeenCalledWith(
		expect.objectContaining({
			holeIndex: 1,
			changes: [{ player: 0, result: 4 }],
		}),
	);
	// Once Convex has it, as with the last hole's Save.
	expect(mocks.navigate).toHaveBeenCalledWith({
		to: "/live/$code",
		params: { code: "K7M4QP" },
	});
});

it("stays on the card when a save on the way to the leaderboard fails", async () => {
	mocks.save.mockRejectedValue(new Error("down"));
	await open();
	await act(async () =>
		fireEvent.click(
			screen.getByRole("button", { name: "More strokes for Anna" }),
		),
	);
	await act(async () => fireEvent.click(screen.getByText("View leaderboard")));
	expect(mocks.navigate).not.toHaveBeenCalled();
	expect(screen.getByRole("alert").textContent).toContain("Hole 2");
	// The failed scores live only here now: Back asks before dropping them.
	expect(mocks.shouldBlock()).toBe(true);
});

it("names holes by the course's numbers", async () => {
	mocks.competition = competition({
		flights: [mocks.flight],
		holes: [
			{ ref: "10", par: 4, strokeIndex: 1 },
			{ ref: "11", par: 3, strokeIndex: 2 },
		],
	});
	await open();
	expect(screen.getByRole("heading", { name: "Hole 11" })).toBeTruthy();
	expect(
		screen.getByRole("button", { name: "Hole 10, filled in" }),
	).toBeTruthy();
});

it("does not replay a sent last hole when Save is pressed again", async () => {
	mocks.save.mockResolvedValue(null);
	// An earlier failure keeps the scorer on the card after the last save.
	mocks.save.mockRejectedValueOnce(new Error("finished"));
	await open();
	fireEvent.click(
		screen.getByRole("button", { name: "More strokes for Anna" }),
	);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	expect(mocks.navigate).not.toHaveBeenCalled();
	// Retrying sends the failed changes; a second Save adds nothing new.
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Try again" })),
	);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	expect(mocks.save).toHaveBeenLastCalledWith({
		code: "K7M4QP",
		key: KEY,
		holeIndex: 1,
		changes: [],
	});
	expect(mocks.navigate).toHaveBeenCalled();
});

it("offers sign-up when the flight on this device was removed", async () => {
	mocks.flight = null;
	await open();
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Sign up my flight" })),
	);
	expect(localStorage.getItem("fairway.live.K7M4QP")).toBeNull();
	expect(screen.getByRole("button", { name: "Sign up flight" })).toBeTruthy();
});
