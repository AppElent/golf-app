import { renderHook } from "@testing-library/react";
import { ConvexProvider, ConvexReactClient, useAction } from "convex/react";
import { makeFunctionReference } from "convex/server";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({
	captureException: vi.fn(),
	startSpan: vi.fn((_options: unknown, callback: () => unknown) => callback()),
	withScope: vi.fn((callback: (scope: unknown) => void) =>
		callback({ addEventProcessor: vi.fn() }),
	),
}));
vi.mock("@sentry/react", () => sentry);

import { instrumentConvexClient } from "../../lib/observability/convex";

// The real client and hook, with the wire replaced: a `useAction` failure the
// UI catches and only shows still reaches Sentry.
it("reports a failed useAction call the UI catches", async () => {
	const error = new Error(
		"[CONVEX A(rounds:finishRound)] [Request ID: 1] Server Error\nUncaught TypeError: Anna de Vries",
	);
	const client = new ConvexReactClient("https://example-123.convex.cloud", {
		unsavedChangesWarning: false,
	});
	Object.assign(client, {
		cachedSync: { action: vi.fn(() => Promise.reject(error)) },
	});
	instrumentConvexClient(client);

	const wrapper = ({ children }: { children: ReactNode }) => (
		<ConvexProvider client={client}>{children}</ConvexProvider>
	);
	const finishRound = makeFunctionReference<"action">("rounds:finishRound");
	const { result } = renderHook(() => useAction(finishRound), { wrapper });
	const caught = await result.current({}).catch((e: unknown) => e);
	await new Promise((resolve) => setTimeout(resolve, 0));

	expect(caught).toBe(error);
	expect(sentry.captureException).toHaveBeenCalledTimes(1);
	expect(sentry.captureException).toHaveBeenCalledWith(error);
});
