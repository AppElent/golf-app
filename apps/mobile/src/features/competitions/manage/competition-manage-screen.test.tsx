import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { getFunctionName as mockFunctionName } from "convex/server";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { CompetitionManageScreen } from "./competition-manage-screen";

const mockState = {
	mutation: {} as Record<string, jest.Mock>,
	confirm: jest.fn(),
	share: jest.fn(),
	back: jest.fn(),
	guard: {
		prevent: false,
		callback: (_: { repeat: () => void }) => {},
	},
	competition: undefined as unknown,
	live: undefined as unknown,
};
jest.mock("expo-router", () => ({
	Stack: { Screen: () => null },
	useRouter: () => ({ back: mockState.back }),
	usePreventRemove: (
		prevent: boolean,
		callback: (e: { repeat: () => void }) => void,
	) => {
		mockState.guard = { prevent, callback };
	},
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
	...jest.requireActual("../../../monitoring/native-presentation"),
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

const open = () =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<CompetitionManageScreen competitionId={"comp" as never} />
			</LocaleProvider>
		</AppearanceProvider>,
	);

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
		changes: [{ player: 1, result: 4 }],
	});
});

it("opens a hole on the live flight and sends only the players changed", async () => {
	// The cached copy is behind: the live flight has Anna's 6 on hole 2.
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
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Hole 2"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Anna"));
	await fireEvent.press(screen.getByText("Save hole"));
	expect(mockState.mutation["competitions:correctHole"]).toHaveBeenCalledWith({
		flightId: "f1",
		holeIndex: 1,
		changes: [{ player: 0, result: 7 }],
	});
});

it("ignores edits while a correction is being saved", async () => {
	let finish = () => {};
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	// The save stays on its way until finish() below.
	await fireEvent.press(screen.getByText("Save hole"));
	await fireEvent.press(screen.getByLabelText("Hole 2"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Anna"));
	// Still hole 1, unchanged: the edits made during the save were refused.
	expect(screen.getByLabelText("Hole 1")).toBeChecked();
	expect(screen.getByLabelText("Hole 2")).not.toBeChecked();
	expect(mockState.mutation["competitions:correctHole"]).toHaveBeenCalledTimes(
		1,
	);
	expect(mockState.mutation["competitions:correctHole"]).toHaveBeenCalledWith({
		flightId: "f1",
		holeIndex: 0,
		changes: [{ player: 1, result: 6 }],
	});
	finish();
});

it("keeps a correction when the organiser moves to another hole", async () => {
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByLabelText("Hole 1"));
	await fireEvent.press(screen.getByLabelText("Hole 2"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Anna"));
	await fireEvent.press(screen.getByLabelText("Hole 1"));
	await fireEvent.press(screen.getByText("Save hole"));
	const correct = mockState.mutation["competitions:correctHole"];
	expect(correct).toHaveBeenCalledTimes(2);
	expect(correct).toHaveBeenCalledWith({
		flightId: "f1",
		holeIndex: 0,
		changes: [{ player: 1, result: 6 }],
	});
	expect(correct).toHaveBeenCalledWith({
		flightId: "f1",
		holeIndex: 1,
		changes: [{ player: 0, result: 6 }],
	});
});

it("saves only the holes that were corrected", async () => {
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByLabelText("Hole 2"));
	await fireEvent.press(screen.getByText("Save hole"));
	const correct = mockState.mutation["competitions:correctHole"];
	expect(correct).toHaveBeenCalledTimes(1);
	expect(correct).toHaveBeenCalledWith({
		flightId: "f1",
		holeIndex: 0,
		changes: [{ player: 1, result: 6 }],
	});
});

it("offers Save only once a hole was corrected", async () => {
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByText("Save hole"));
	expect(mockState.mutation["competitions:correctHole"]).not.toHaveBeenCalled();
	expect(screen.getByText("Save hole")).toBeTruthy();
});

it("a late save does not close another flight's correction", async () => {
	const [f1] = competition.flights;
	mockState.competition = {
		...competition,
		flights: [
			f1,
			{
				...f1,
				_id: "f2",
				number: 2,
				players: [{ name: "Cor", tee: 0, results: Array(9).fill(null) }],
			},
		],
	};
	let finish = () => {};
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	await open();
	// Closing an editor while it saves asks first; the organiser agrees.
	mockState.confirm.mockResolvedValue(true);
	await fireEvent.press(screen.getAllByText("Correct a hole")[0]);
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByText("Save hole"));
	// Flight 2's editor replaces flight 1's while its save is on its way.
	await fireEvent.press(screen.getAllByText("Correct a hole")[1]);
	await act(async () => finish());
	expect(screen.getByLabelText("Increase Strokes for Cor")).toBeTruthy();
});

it("a late save does not close the same flight's reopened correction", async () => {
	let finish = () => {};
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	await open();
	// Closing an editor while it saves asks first; the organiser agrees.
	mockState.confirm.mockResolvedValue(true);
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByText("Save hole"));
	// Closed and reopened while the first save is on its way.
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Anna"));
	await act(async () => finish());
	expect(screen.getByLabelText("Increase Strokes for Anna")).toBeTruthy();
});

it("asks before Back while a correction is saving", async () => {
	let finish = () => {};
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByText("Save hole"));
	expect(mockState.guard.prevent).toBe(true);
	await act(async () => finish());
	expect(mockState.guard.prevent).toBe(false);
});

it("asks before closing a correction that is still saving", async () => {
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() => new Promise<void>(() => {}),
	);
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByText("Save hole"));
	mockState.confirm.mockResolvedValue(false);
	await fireEvent.press(screen.getByText("Correct a hole"));
	expect(mockState.confirm).toHaveBeenCalledWith(
		expect.objectContaining({
			title: "Close while a correction is saving?",
		}),
	);
	// Declined: the editor and its retry stay.
	expect(screen.getByText("Save hole")).toBeTruthy();
});

it("waits for a closed editor's save before finishing", async () => {
	const [f1] = competition.flights;
	mockState.competition = {
		...competition,
		flights: [f1, { ...f1, _id: "f2", number: 2 }],
	};
	mockState.mutation["competitions:setFinished"] = jest.fn();
	let finish = () => {};
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
	);
	await open();
	// Closing an editor while it saves asks first; the organiser agrees.
	mockState.confirm.mockResolvedValue(true);
	await fireEvent.press(screen.getAllByText("Correct a hole")[0]);
	await fireEvent.press(
		screen.getAllByLabelText("Increase Strokes for Bas")[0],
	);
	await fireEvent.press(screen.getByText("Save hole"));
	await fireEvent.press(screen.getAllByText("Correct a hole")[1]);
	await fireEvent.press(screen.getByText("Finish competition"));
	expect(mockState.mutation["competitions:setFinished"]).not.toHaveBeenCalled();
	await act(async () => finish());
	await fireEvent.press(screen.getByText("Finish competition"));
	expect(mockState.mutation["competitions:setFinished"]).toHaveBeenCalled();
});

it("asks before closing a correction with unsaved changes", async () => {
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	mockState.confirm.mockResolvedValue(false);
	await fireEvent.press(screen.getByText("Correct a hole"));
	expect(mockState.confirm).toHaveBeenCalledTimes(1);
	expect(screen.getByText("Save hole")).toBeTruthy();
	mockState.confirm.mockResolvedValue(true);
	await fireEvent.press(screen.getByText("Correct a hole"));
	expect(screen.queryByText("Save hole")).toBeNull();
	// Closed and clean: opening again asks nothing.
	await fireEvent.press(screen.getByText("Correct a hole"));
	expect(mockState.confirm).toHaveBeenCalledTimes(2);
});

it("asks before finishing over unsaved corrections", async () => {
	mockState.mutation["competitions:setFinished"] = jest.fn();
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	mockState.confirm.mockResolvedValue(false);
	await fireEvent.press(screen.getByText("Finish competition"));
	expect(mockState.confirm).toHaveBeenCalledTimes(1);
	expect(mockState.mutation["competitions:setFinished"]).not.toHaveBeenCalled();
	mockState.confirm.mockResolvedValue(true);
	await fireEvent.press(screen.getByText("Finish competition"));
	expect(mockState.mutation["competitions:setFinished"]).toHaveBeenCalledWith({
		competitionId: "comp",
		finished: true,
	});
});

it("does not finish while a correction is being saved", async () => {
	mockState.mutation["competitions:setFinished"] = jest.fn();
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() => new Promise<void>(() => {}),
	);
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	await fireEvent.press(screen.getByText("Save hole"));
	await fireEvent.press(screen.getByText("Finish competition"));
	expect(mockState.mutation["competitions:setFinished"]).not.toHaveBeenCalled();
});

it("finishes once a correction has saved and closed", async () => {
	mockState.mutation["competitions:setFinished"] = jest.fn();
	let saved = () => {};
	mockState.mutation["competitions:correctHole"] = jest.fn(
		() =>
			new Promise<void>((resolve) => {
				saved = resolve;
			}),
	);
	await open();
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	// The save is seen on its way before it lands.
	await fireEvent.press(screen.getByText("Save hole"));
	await act(async () => saved());
	expect(screen.queryByText("Save hole")).toBeNull();
	await fireEvent.press(screen.getByText("Finish competition"));
	expect(mockState.mutation["competitions:setFinished"]).toHaveBeenCalledWith({
		competitionId: "comp",
		finished: true,
	});
});

it("asks before Back leaves unsaved corrections", async () => {
	await open();
	expect(mockState.guard.prevent).toBe(false);
	await fireEvent.press(screen.getByText("Correct a hole"));
	await fireEvent.press(screen.getByLabelText("Increase Strokes for Bas"));
	expect(mockState.guard.prevent).toBe(true);
	const repeat = jest.fn();
	mockState.confirm.mockResolvedValue(false);
	await act(async () => mockState.guard.callback({ repeat }));
	expect(repeat).not.toHaveBeenCalled();
	mockState.confirm.mockResolvedValue(true);
	await act(async () => mockState.guard.callback({ repeat }));
	expect(repeat).toHaveBeenCalled();
	expect(mockState.guard.prevent).toBe(false);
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
