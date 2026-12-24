import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { getFunctionName as mockFunctionName } from "convex/server";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { CompetitionCreateScreen } from "./competition-create-screen";

const mockCreate = jest.fn();
const mockReplace = jest.fn();
const mockConfirm = jest.fn();
const mockGuard = {
	prevent: false,
	callback: (_: { repeat: () => void }) => {},
};
jest.mock("expo-router", () => ({
	useRouter: () => ({ replace: mockReplace }),
	usePreventRemove: (
		prevent: boolean,
		callback: (e: { repeat: () => void }) => void,
	) => {
		mockGuard.prevent = prevent;
		mockGuard.callback = callback;
	},
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
const mockHoles = Array.from({ length: 18 }, (_, i) => ({
	number: i + 1,
	ref: String(i + 1),
	par: 4,
	strokeIndex: i + 1,
}));
jest.mock("../../../convex/query-cache", () => ({
	// The course detail seeds the form, so it must come from the live query:
	// the cached hook has no copy of it here.
	useQuery: (query: unknown, args?: unknown) =>
		mockFunctionName(query as never) === "courses:get"
			? undefined
			: mockLive(query, args),
	useLiveQuery: (query: unknown, args?: unknown) => mockLive(query, args),
}));
function mockLive(query: unknown, args?: unknown) {
	if (args === "skip") return undefined;
	switch (mockFunctionName(query as never)) {
		case "courses:list":
			return [{ _id: "course", name: "Oude Maas", city: "Rhoon" }];
		case "settings:get":
			return {};
		case "courses:get":
			return {
				course: { _id: "course", name: "Oude Maas" },
				tees: [
					{ _id: "tee", name: "Geel", courseRating: 71.2, slopeRating: 128 },
				],
				holes: mockHoles,
			};
		default:
			return undefined;
	}
}
jest.mock("convex/react", () => ({ useMutation: () => mockCreate }));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn(), success: jest.fn() }),
}));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const open = () =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<CompetitionCreateScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);

beforeEach(() => {
	mockCreate.mockReset();
	mockReplace.mockReset();
});

it("says what is missing instead of creating", async () => {
	await open();
	await fireEvent.press(screen.getByText("Create competition"));
	expect(mockCreate).not.toHaveBeenCalled();
	expect(
		screen.getAllByText("Give the competition a name.").length,
	).toBeGreaterThan(0);
});

it("creates on the picked course with its tee and 18 holes", async () => {
	mockCreate.mockResolvedValue({ competitionId: "comp", code: "K7M4QP" });
	let guardedOnReplace: boolean | null = null;
	mockReplace.mockImplementation(() => {
		guardedOnReplace = mockGuard.prevent;
	});
	await open();
	await fireEvent.changeText(screen.getByLabelText("Name"), "Kerstcup");
	await fireEvent.press(screen.getByText("Oude Maas"));
	expect(await screen.findByText("Geel")).toBeTruthy();
	await fireEvent.press(screen.getByText("Create competition"));
	expect(mockCreate).toHaveBeenCalledWith(
		expect.objectContaining({
			name: "Kerstcup",
			courseId: "course",
			teeId: "tee",
			holeRefs: mockHoles.map((h) => h.ref),
			loopLabel: "1–9 + 10–18",
			format: "stableford",
			scoring: "net",
		}),
	);
	expect(mockReplace).toHaveBeenCalledWith({
		pathname: "/competitions/[competitionId]",
		params: { competitionId: "comp" },
	});
	// The guard is down by then, so Back's guard does not catch the replace.
	expect(guardedOnReplace).toBe(false);
});

it("asks before Back leaves a started setup", async () => {
	await open();
	expect(mockGuard.prevent).toBe(false);
	await fireEvent.changeText(screen.getByLabelText("Name"), "Kerstcup");
	expect(mockGuard.prevent).toBe(true);
	const repeat = jest.fn();
	mockConfirm.mockResolvedValue(false);
	await act(async () => mockGuard.callback({ repeat }));
	expect(repeat).not.toHaveBeenCalled();
	mockConfirm.mockResolvedValue(true);
	await act(async () => mockGuard.callback({ repeat }));
	expect(repeat).toHaveBeenCalled();
	expect(mockGuard.prevent).toBe(false);
});

it("locks the form while the competition is being created", async () => {
	mockCreate.mockReturnValue(new Promise(() => {}));
	await open();
	await fireEvent.changeText(screen.getByLabelText("Name"), "Kerstcup");
	await fireEvent.press(screen.getByText("Oude Maas"));
	expect(await screen.findByText("Geel")).toBeTruthy();
	// The press awaits the create, which stays on its way.
	void fireEvent.press(screen.getByText("Create competition"));
	await act(async () => {});
	expect(screen.getByTestId("competition-form")).toHaveProp(
		"pointerEvents",
		"none",
	);
	// Back still asks: if the create fails, the setup is here to retry.
	expect(mockGuard.prevent).toBe(true);
});
