import { fireEvent, render, screen } from "@testing-library/react-native";
import { getFunctionName as mockFunctionName } from "convex/server";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { CompetitionManageScreen } from "./competition-manage-screen";

const mockState = {
	mutation: {} as Record<string, jest.Mock>,
	confirm: jest.fn(),
	share: jest.fn(),
	back: jest.fn(),
	competition: undefined as unknown,
	live: undefined as unknown,
};
jest.mock("expo-router", () => ({
	Stack: { Screen: () => null },
	useRouter: () => ({ back: mockState.back }),
}));
jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
jest.mock("../../../convex/query-cache", () => ({
	useQuery: () => mockState.competition,
	useLiveQuery: () => mockState.live ?? mockState.competition,
}));
jest.mock("convex/react", () => ({
	useMutation: (ref: unknown) => {
		const name = mockFunctionName(ref as never);
		mockState.mutation[name] ??= jest.fn().mockResolvedValue(undefined);
		return mockState.mutation[name];
	},
}));
jest.mock("../../../monitoring/native-presentation", () => ({
	share: (...args: unknown[]) => mockState.share(...args),
	showAlert: jest.fn(),
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockState.confirm,
}));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn(), success: jest.fn() }),
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));

const competition = {
	_id: "comp",
	name: "Kerstwedstrijd",
	date: "2026-12-26",
	code: "K7M4QP",
	courseName: "Oude Maas",
	holes: Array.from({ length: 9 }, (_, i) => ({
		ref: String(i + 1),
		par: 4,
		strokeIndex: i + 1,
	})),
	tees: [{ name: "Geel", courseRating: 35, slopeRating: 125 }],
	format: "stableford",
	scoring: "net",
	signupOpen: true,
	finished: false,
	flights: [
		{
			_id: "f1",
			number: 1,
			startHoleIndex: 0,
			players: [
				{ name: "Anna", tee: 0, results: [4, 5, ...Array(7).fill(null)] },
				{ name: "Bas", tee: 0, results: [5, ...Array(8).fill(null)] },
			],
		},
	],
};

const tree = () => (
	<AppearanceProvider>
		<LocaleProvider>
			<CompetitionManageScreen competitionId={"comp" as never} />
		</LocaleProvider>
	</AppearanceProvider>
);
const open = () => render(tree());

beforeEach(() => {
	mockState.mutation = {};
	mockState.confirm.mockReset();
	mockState.share.mockReset().mockResolvedValue(undefined);
	mockState.back.mockReset();
	mockState.competition = competition;
	mockState.live = undefined;
});

it("shows the code, QR code and link, and each flight", async () => {
	await open();
	expect(screen.getByText("K7M 4QP")).toBeTruthy();
	expect(
		screen.getByLabelText("QR code for the leaderboard of Kerstwedstrijd"),
	).toBeTruthy();
	expect(
		screen.getByText("https://fairway.appelent.nl/live/K7M4QP"),
	).toBeTruthy();
	expect(screen.getByText("Anna, Bas")).toBeTruthy();
	expect(screen.getByText("1 hole played")).toBeTruthy();
});

it("sends a flight's score link with the key in the fragment", async () => {
	mockState.mutation["competitions:flightKey"] = jest
		.fn()
		.mockResolvedValue("0123456789abcdef0123456789abcdef");
	await open();
	await fireEvent.press(screen.getAllByText("Send score link")[0]);
	expect(mockState.share).toHaveBeenCalledWith({
		message: expect.stringContaining(
			"https://fairway.appelent.nl/live/K7M4QP/score#key=0123456789abcdef0123456789abcdef",
		),
	});
});

it("corrects a hole for the flight", async () => {
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Hole 2"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByText("Save hole"));
	expect(mockState.mutation["competitions:correctHole"]).toHaveBeenCalledWith({
		flightId: "f1",
		holeIndex: 1,
		results: [5, 4],
	});
});

it("keeps a score the flight saved while the organiser corrected", async () => {
	const view = await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Hole 2"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	// Anna's scorer saves hole 2 again before the organiser taps Save.
	const [f1] = competition.flights;
	mockState.live = {
		...competition,
		flights: [
			{
				...f1,
				players: [
					{ ...f1.players[0], results: [4, 6, ...Array(7).fill(null)] },
					f1.players[1],
				],
			},
		],
	};
	await view.rerender(tree());
	await fireEvent.press(screen.getByText("Save hole"));
	expect(mockState.mutation["competitions:correctHole"]).toHaveBeenCalledWith({
		flightId: "f1",
		holeIndex: 1,
		results: [6, 4],
	});
});

it("deletes the competition only after the confirm", async () => {
	await open();
	mockState.confirm.mockResolvedValue(false);
	await fireEvent.press(screen.getByText("Delete competition"));
	expect(mockState.mutation["competitions:remove"]).not.toHaveBeenCalled();
	mockState.confirm.mockResolvedValue(true);
	await fireEvent.press(screen.getByText("Delete competition"));
	expect(mockState.mutation["competitions:remove"]).toHaveBeenCalledWith({
		competitionId: "comp",
	});
	expect(mockState.back).toHaveBeenCalled();
});

it("says so when the competition is gone", async () => {
	mockState.competition = null;
	await open();
	expect(screen.getByText("This competition no longer exists.")).toBeTruthy();
});
