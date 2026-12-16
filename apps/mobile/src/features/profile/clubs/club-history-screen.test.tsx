import { fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { ClubHistoryScreen } from "./club-history-screen";

const mockMore = jest.fn();
let mockOnline = true;
let mockStatus = "Exhausted";
const mockRows = [
	{
		_id: "a",
		carryMeters: 150,
		totalMeters: 164,
		source: "measured",
		shots: 11,
		at: Date.UTC(2026, 5, 20),
	},
	{
		_id: "b",
		carryMeters: 150,
		totalMeters: 162,
		source: "entered",
		at: Date.UTC(2025, 5, 20),
	},
	{ _id: "c", carryMeters: 145, source: "entered" },
];
jest.mock("expo-router", () => ({
	useLocalSearchParams: () => ({ clubId: "club" }),
}));
jest.mock("../../../convex/api", () => ({
	api: { clubs: { list: "clubs" }, settings: { get: "settings" } },
}));
jest.mock("../../../convex/query-cache", () => ({
	useQuery: (query: string) =>
		query === "clubs" ? [{ _id: "club", name: "7i" }] : { units: "m" },
	usePaginatedQuery: () => ({
		results: mockRows,
		status: mockStatus,
		loadMore: mockMore,
	}),
}));
jest.mock("convex/react", () => ({
	useConvexConnectionState: () => ({ isWebSocketConnected: mockOnline }),
}));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("../../../ui/nav-header", () => ({ NavHeader: () => null }));
const openHistory = () =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<ClubHistoryScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);
beforeEach(() => {
	mockOnline = true;
	mockStatus = "Exhausted";
});
it("groups the current value and older changes by year, with an undated original", async () => {
	await openHistory();
	expect(screen.getByText("2026")).toBeTruthy();
	expect(screen.getByText("2025")).toBeTruthy();
	expect(screen.getByText("Earlier")).toBeTruthy();
	expect(screen.getByText("Date unknown")).toBeTruthy();
	expect(screen.getByText(/From 11 shots · Total \+2 m/)).toBeTruthy();
	expect(screen.getByText(/Carry \+5 m · Total added/)).toBeTruthy();
});
it("waits for the predecessor before labeling a page boundary", async () => {
	mockStatus = "CanLoadMore";
	await openHistory();
	expect(screen.queryByText("Earlier")).toBeNull();
	await fireEvent.press(screen.getByText("Show earlier distances"));
	expect(mockMore).toHaveBeenCalledWith(25);
});
it("explains an offline history without showing stale rows", async () => {
	mockOnline = false;
	await openHistory();
	expect(screen.getByText(/History will load/)).toBeTruthy();
	expect(screen.queryByText("2026")).toBeNull();
});
