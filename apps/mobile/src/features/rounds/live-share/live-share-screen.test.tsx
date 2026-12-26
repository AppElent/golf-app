import {
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react-native";
import { getFunctionName as mockFunctionName } from "convex/server";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { LiveShareScreen } from "./live-share-screen";

const TOKEN = "0123456789abcdef0123456789abcdef";

const mockState = {
	locale: "en",
	mutation: {} as Record<string, jest.Mock>,
	confirm: jest.fn(),
	share: jest.fn(),
	copy: jest.fn(),
	back: jest.fn(),
	current: undefined as unknown,
	connection: { hasEverConnected: true, isWebSocketConnected: true },
	toast: { error: jest.fn(), success: jest.fn() },
};
jest.mock("expo-localization", () => ({
	getLocales: () => [{ languageTag: mockState.locale }],
}));
jest.mock("expo-clipboard", () => ({
	setStringAsync: (...args: unknown[]) => mockState.copy(...args),
}));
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
	useQuery: () => mockState.current,
	useLiveQuery: () => mockState.current,
}));
jest.mock("convex/react", () => ({
	useConvexConnectionState: () => mockState.connection,
	useMutation: (ref: unknown) => {
		const name = mockFunctionName(ref as never);
		mockState.mutation[name] ??= jest
			.fn()
			.mockResolvedValue(
				name === "liveShares:stop" ? { stopped: true } : undefined,
			);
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
	useToast: () => mockState.toast,
}));
jest.mock("../../../ui/nav-header", () => ({ NavHeader: () => null }));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));

const open = () =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<LiveShareScreen roundId={"round1" as never} course="Oude Maas" />
			</LocaleProvider>
		</AppearanceProvider>,
	);

beforeEach(() => {
	mockState.locale = "en";
	mockState.mutation = {};
	mockState.confirm.mockReset();
	mockState.copy.mockReset().mockResolvedValue(true);
	mockState.share.mockReset().mockResolvedValue(undefined);
	mockState.current = undefined;
	mockState.toast = { error: jest.fn(), success: jest.fn() };
	mockState.connection = { hasEverConnected: true, isWebSocketConnected: true };
});

it("makes a link for a round that is not shared", async () => {
	mockState.current = null;
	await open();
	expect(screen.queryByText("Copy link")).toBeNull();
	await fireEvent.press(screen.getByText("Make link"));
	await waitFor(() =>
		expect(mockState.mutation["liveShares:start"]).toHaveBeenCalledWith({
			roundId: "round1",
		}),
	);
});

it("shows and shares the link of a shared round", async () => {
	mockState.current = { token: TOKEN, showNames: false };
	await open();
	const link = `https://fairway.appelent.nl/r/${TOKEN}`;
	expect(screen.getByText(link)).toBeTruthy();
	expect(
		screen.getByLabelText("QR code for the live page of this round"),
	).toBeTruthy();
	await fireEvent.press(screen.getByText("Share link"));
	expect(mockState.share).toHaveBeenCalledWith({
		message: `Follow my round at Oude Maas live: ${link}`,
	});
});

it("copies just the displayed URL without opening the share sheet", async () => {
	mockState.current = { token: TOKEN, showNames: false };
	await open();
	await fireEvent.press(screen.getByRole("button", { name: "Copy link" }));
	await waitFor(() =>
		expect(mockState.toast.success).toHaveBeenCalledWith("Link copied."),
	);
	expect(mockState.copy).toHaveBeenCalledWith(
		`https://fairway.appelent.nl/r/${TOKEN}`,
		{
			android: { isSensitive: true },
		},
	);
	expect(mockState.share).not.toHaveBeenCalled();
});

it("waits for the clipboard before confirming in Dutch and enabling stop", async () => {
	mockState.locale = "nl";
	mockState.current = { token: TOKEN, showNames: false };
	let finish!: (copied: boolean) => void;
	mockState.copy.mockReturnValueOnce(
		new Promise<boolean>((resolve) => {
			finish = resolve;
		}),
	);
	await open();
	await fireEvent.press(screen.getByText("Kopieer link"));
	expect(screen.getByRole("button", { name: "Stop met delen" })).toBeDisabled();
	expect(mockState.toast.success).not.toHaveBeenCalled();
	finish(true);
	await waitFor(() => {
		expect(mockState.toast.success).toHaveBeenCalledWith("Link gekopieerd.");
		expect(
			screen.getByRole("button", { name: "Stop met delen" }),
		).toBeEnabled();
	});
});

it.each(["refused", "rejected"])(
	"offers manual copy when clipboard access is %s",
	async (failure) => {
		mockState.current = { token: TOKEN, showNames: false };
		if (failure === "refused") mockState.copy.mockResolvedValueOnce(false);
		else mockState.copy.mockRejectedValueOnce(new Error("unavailable"));
		await open();
		await fireEvent.press(screen.getByText("Copy link"));
		await waitFor(() =>
			expect(mockState.toast.error).toHaveBeenCalledWith(
				expect.stringContaining("Press and hold"),
			),
		);
		expect(mockState.toast.success).not.toHaveBeenCalled();
		expect(screen.getByText("Stop sharing")).toBeEnabled();
	},
);

it("switches between initials and names", async () => {
	mockState.current = { token: TOKEN, showNames: false };
	await open();
	await fireEvent(screen.getByRole("switch"), "valueChange", true);
	await waitFor(() =>
		expect(mockState.mutation["liveShares:setShowNames"]).toHaveBeenCalledWith({
			roundId: "round1",
			token: TOKEN,
			showNames: true,
		}),
	);
});

it("stops sharing only after confirming", async () => {
	mockState.current = { token: TOKEN, showNames: true };
	await open();
	mockState.confirm.mockResolvedValueOnce(false);
	await fireEvent.press(screen.getByText("Stop sharing"));
	await waitFor(() => expect(mockState.confirm).toHaveBeenCalledTimes(1));
	expect(mockState.mutation["liveShares:stop"]).not.toHaveBeenCalled();
	mockState.confirm.mockResolvedValueOnce(true);
	await fireEvent.press(screen.getByText("Stop sharing"));
	await waitFor(() =>
		expect(mockState.mutation["liveShares:stop"]).toHaveBeenCalledWith({
			roundId: "round1",
			token: TOKEN,
		}),
	);
});

it("does not claim a stop when a newer link replaced the shown one", async () => {
	mockState.current = { token: TOKEN, showNames: false };
	mockState.mutation["liveShares:stop"] = jest
		.fn()
		.mockResolvedValue({ stopped: false });
	await open();
	mockState.confirm.mockResolvedValueOnce(true);
	await fireEvent.press(screen.getByText("Stop sharing"));
	await waitFor(() => expect(mockState.toast.error).toHaveBeenCalled());
	expect(mockState.toast.success).not.toHaveBeenCalled();
});

it("says it needs a connection when signal drops", async () => {
	mockState.current = { token: TOKEN, showNames: false };
	mockState.connection = {
		hasEverConnected: true,
		isWebSocketConnected: false,
	};
	await open();
	expect(screen.getByTestId("live-share-offline")).toBeTruthy();
	expect(screen.queryByText("Copy link")).toBeNull();
	expect(screen.queryByText("Stop sharing")).toBeNull();
});
