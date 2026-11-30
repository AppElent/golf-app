import type { ConvexReactClient } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { beforeEach, describe, expect, it, vi } from "vitest";

const processors = vi.hoisted(
	() => [] as Array<(event: Record<string, unknown>) => unknown>,
);
const sentry = vi.hoisted(() => ({
	captureException: vi.fn(),
	startSpan: vi.fn((_options: unknown, callback: () => unknown) => callback()),
	withScope: vi.fn((callback: (scope: unknown) => void) =>
		callback({
			addEventProcessor: (
				processor: (event: Record<string, unknown>) => unknown,
			) => processors.push(processor),
		}),
	),
}));
vi.mock("@sentry/react", () => sentry);

import { instrumentConvexClient } from "./convex";

const setScore = makeFunctionReference<"mutation">("rounds:setScore");
const args = { strokes: 4, player: "Anna" };
const serverError = (fn: string) =>
	new Error(
		`[CONVEX M(${fn})] [Request ID: 1] Server Error\nUncaught TypeError: Anna de Vries`,
	);

function clientRejecting(error: unknown) {
	const calls = {
		query: vi.fn().mockRejectedValue(error),
		mutation: vi.fn().mockRejectedValue(error),
		action: vi.fn().mockRejectedValue(error),
	};
	const client = { ...calls } as unknown as ConvexReactClient;
	return { client: instrumentConvexClient(client), calls };
}

/** Lets the reporter's `.catch` run after the caller's. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	vi.clearAllMocks();
	processors.length = 0;
});

describe("instrumentConvexClient", () => {
	it.each(["query", "mutation", "action"] as const)(
		"reports a failed %s once, by name and error class only",
		async (kind) => {
			const failure = serverError("rounds:setScore");
			const { client, calls } = clientRejecting(failure);
			const run = client[kind] as unknown as (
				...a: unknown[]
			) => Promise<unknown>;

			await expect(run(setScore, args)).rejects.toBe(failure);
			await expect(run(setScore, args)).rejects.toBe(failure);
			await settle();

			expect(calls[kind]).toHaveBeenCalledWith(setScore, args);
			expect(sentry.captureException).toHaveBeenCalledTimes(1);
			expect(sentry.captureException).toHaveBeenCalledWith(failure);
			const event = processors[0]?.({
				tags: { app: "fairway-web" },
				exception: { values: [{ type: "Error", value: failure.message }] },
			});
			expect(JSON.stringify(event)).not.toContain("Anna");
			expect(event).toMatchObject({
				tags: { app: "fairway-web", func: "rounds:setScore", func_type: kind },
				fingerprint: ["convex-call-failure", "rounds:setScore"],
				exception: {
					values: [
						{
							type: "ConvexCallFailed",
							value: "rounds:setScore: TypeError (message withheld)",
						},
					],
				},
			});
		},
	);

	it("leaves expected ConvexErrors to the UI", async () => {
		const { client } = clientRejecting(new ConvexError("Course not found."));

		await expect(client.mutation(setScore, args)).rejects.toBeInstanceOf(
			ConvexError,
		);
		await settle();
		expect(sentry.captureException).not.toHaveBeenCalled();
	});

	it("passes successful results through untouched, inside a mutation span", async () => {
		const mutation = vi.fn().mockResolvedValue("ok");
		const client = instrumentConvexClient({
			query: vi.fn(),
			mutation,
			action: vi.fn(),
		} as unknown as ConvexReactClient);

		await expect(client.mutation(setScore, args)).resolves.toBe("ok");
		expect(sentry.startSpan).toHaveBeenCalledWith(
			{ name: "rounds:setScore", op: "convex.mutation" },
			expect.any(Function),
		);
		expect(sentry.captureException).not.toHaveBeenCalled();
	});

	it("never lets a failing SDK reach the caller", async () => {
		sentry.withScope.mockImplementationOnce(() => {
			throw new Error("sdk down");
		});
		const failure = serverError("rounds:setScore");
		const { client } = clientRejecting(failure);

		await expect(client.mutation(setScore, args)).rejects.toBe(failure);
		await settle();
	});
});
