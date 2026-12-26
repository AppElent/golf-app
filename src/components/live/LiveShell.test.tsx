import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CodeEntry } from "./LiveShell";

afterEach(() => {
	vi.unstubAllGlobals();
	cleanup();
});

it("loads a typed code through the Worker and stays in the browser", () => {
	const assign = vi.fn();
	render(<CodeEntry />);
	const input = screen.getByRole("textbox");
	fireEvent.change(input, { target: { value: "k7m 4qp" } });
	const browser = Object.create(window);
	Object.defineProperty(browser, "location", { value: { assign } });
	vi.stubGlobal("window", browser);
	fireEvent.click(screen.getByRole("button"));
	expect(assign).toHaveBeenCalledWith("/live/K7M4QP?open=web");
});
