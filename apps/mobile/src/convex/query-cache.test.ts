import { renderHook } from "@testing-library/react-native";
import { api } from "./api";
import { useOptionalQuery } from "./query-cache";

const mockQueries = jest.fn();
jest.mock("convex-helpers/react/cache", () => ({
	useQueries: (queries: unknown) => mockQueries(queries),
}));
jest.mock("./last-known", () => ({}));
jest.mock("@clerk/expo", () => ({ useAuth: () => ({}) }));

const read = async (args: { courseId: never } | "skip") =>
	(
		await renderHook(() =>
			useOptionalQuery(api.rounds.courseHoleAverages, args),
		)
	).result.current;

describe("useOptionalQuery", () => {
	const args = { courseId: "c1" as never };

	it("returns the live answer", async () => {
		mockQueries.mockReturnValue({ result: { rounds: 2, holes: [] } });
		expect(await read(args)).toEqual({ rounds: 2, holes: [] });
	});

	it("reads a failing query as undefined", async () => {
		mockQueries.mockReturnValue({ result: new Error("Could not find") });
		expect(await read(args)).toBeUndefined();
	});

	it("asks nothing when skipped", async () => {
		mockQueries.mockReturnValue({});
		expect(await read("skip")).toBeUndefined();
		expect(mockQueries).toHaveBeenLastCalledWith({});
	});
});
