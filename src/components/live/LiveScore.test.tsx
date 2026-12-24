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
			isWebSocketConnected: true,
		}),
		subscribeToConnectionState: () => () => {},
	}),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: React.ReactNode }) => (
		<a href="/">{children}</a>
	),
	useNavigate: () => mocks.navigate,
}));

import { LiveScore } from "./LiveScore";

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

it("keeps a score the organiser entered meanwhile for a player not changed here", async () => {
	mocks.save.mockResolvedValue(null);
	const view = await open();
	fireEvent.click(
		screen.getByRole("button", { name: "More strokes for Anna" }),
	);
	// The organiser corrects Bas on hole 2 before Anna's scorer saves.
	mocks.flight = flight([
		[4, null],
		[5, 6],
	]);
	view.rerender(<LiveScore code="K7M4QP" fresh={false} />);
	await act(async () =>
		fireEvent.click(screen.getByRole("button", { name: /save and view/i })),
	);
	expect(mocks.save).toHaveBeenCalledWith({
		code: "K7M4QP",
		key: KEY,
		holeIndex: 1,
		results: [4, 6],
	});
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
