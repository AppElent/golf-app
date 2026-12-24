import { fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { CompetitionsListScreen } from "./competitions-list-screen";

const mockPush = jest.fn();
let mockRows: unknown[] | undefined = [];
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("../../../convex/api", () => ({
	api: { competitions: { mine: "mine" } },
}));
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("../../../convex/query-cache", () => ({
	useQuery: () => mockRows,
}));

const open = () =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<CompetitionsListScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);

beforeEach(() => mockPush.mockReset());

it("invites the first competition when there is none", async () => {
	mockRows = [];
	await open();
	expect(screen.getByText("No competitions yet")).toBeTruthy();
	await fireEvent.press(screen.getByText("New competition"));
	expect(mockPush).toHaveBeenCalledWith("/competitions/new");
});

it("lists competitions with their code and opens one", async () => {
	mockRows = [
		{
			_id: "c1",
			name: "Kerstwedstrijd",
			date: "2026-12-26",
			code: "K7M4QP",
			courseName: "Oude Maas",
			finished: true,
			flights: 3,
			players: 10,
		},
	];
	await open();
	expect(screen.getByText("Kerstwedstrijd")).toBeTruthy();
	expect(screen.getByText("K7M 4QP")).toBeTruthy();
	expect(screen.getByText(/Oude Maas · 3 flights · Final/)).toBeTruthy();
	await fireEvent.press(screen.getByText("Kerstwedstrijd"));
	expect(mockPush).toHaveBeenCalledWith({
		pathname: "/competitions/[competitionId]",
		params: { competitionId: "c1" },
	});
});
