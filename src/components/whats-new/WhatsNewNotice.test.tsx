import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import feed from "../../../packages/core/src/__fixtures__/whats-new-feed.json";

let mockPath = "/courses";
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, ...props }: { to: string } & object) => (
		<a href={to} {...props} />
	),
	useRouterState: ({
		select,
	}: {
		select: (s: { location: { pathname: string } }) => unknown;
	}) => select({ location: { pathname: mockPath } }),
}));

import { resetWhatsNewForTests, SEEN_KEY } from "./use-whats-new";
import { WhatsNewNotice } from "./WhatsNewNotice";

const fetchFeed = vi.spyOn(globalThis, "fetch");

// Node's own half-made localStorage shadows jsdom's; keep one in memory.
const store = new Map<string, string>();
const memoryStorage = {
	getItem: (key: string) => store.get(key) ?? null,
	setItem: (key: string, value: string) => void store.set(key, value),
	clear: () => store.clear(),
};
Object.defineProperty(window, "localStorage", {
	configurable: true,
	value: memoryStorage,
});
const localStorage = memoryStorage;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	mockPath = "/courses";
	localStorage.clear();
	resetWhatsNewForTests();
	fetchFeed.mockReset();
	fetchFeed.mockImplementation(async () => Response.json(feed));
	// jsdom has no modal dialogs.
	HTMLDialogElement.prototype.showModal = vi.fn(function (
		this: HTMLDialogElement,
	) {
		this.open = true;
	});
});
afterEach(cleanup);

it("shows the release the web runs once, in English, and remembers it", async () => {
	render(<WhatsNewNotice />);
	expect(
		await screen.findByRole("heading", { name: "New in Fairway" }),
	).toBeTruthy();
	// The web runs the newest release on the web, even before the App Store.
	expect(screen.getByText("Version 1.1.0")).toBeTruthy();
	expect(screen.getByText("Aim with one ring")).toBeTruthy();
	const shot = screen.getAllByRole("img")[0];
	expect(shot?.getAttribute("alt")).toMatch(/^The ring on hole 8/);
	expect(shot?.getAttribute("width")).toBe("402");
	expect(shot?.getAttribute("height")).toBe("630");
	expect(localStorage.getItem(SEEN_KEY)).toBe("1.1.0@2026-12-11");

	cleanup();
	render(<WhatsNewNotice />);
	await flush();
	expect(screen.queryByRole("heading", { name: "New in Fairway" })).toBeNull();
});

it("shows nothing when the feed will not load", async () => {
	fetchFeed.mockRejectedValue(new TypeError("Failed to fetch"));
	const { container } = render(<WhatsNewNotice />);
	await flush();
	expect(container.innerHTML).toBe("");
	expect(localStorage.getItem(SEEN_KEY)).toBeNull();
});

it("stays out of the way on the list itself", async () => {
	mockPath = "/whats-new";
	render(<WhatsNewNotice />);
	await flush();
	expect(fetchFeed).not.toHaveBeenCalled();
});

it("shows nothing when storage is blocked, rather than on every visit", async () => {
	vi.spyOn(memoryStorage, "setItem").mockImplementationOnce(() => {
		throw new DOMException("blocked", "SecurityError");
	});
	const { container } = render(<WhatsNewNotice />);
	await waitFor(() => expect(fetchFeed).toHaveBeenCalled());
	await flush();
	expect(container.innerHTML).toBe("");
});
