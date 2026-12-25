import { act, fireEvent, screen } from "@testing-library/react-native";
import { ConvexError } from "convex/values";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Linking, Text } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { SuggestClubScreen } from "./suggest-club-screen";

const mocks = {
	suggest: jest.fn(),
	upload: jest.fn(),
	pick: jest.fn(),
	confirm: jest.fn(),
	request: jest.fn(),
	openSettings: jest.fn(),
	connection: { hasEverConnected: true, isWebSocketConnected: true },
};

jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
let mockUuid = 0;
jest.mock("expo-crypto", () => ({
	randomUUID: () => `uuid-${++mockUuid}`,
}));
jest.mock("convex/react", () => ({
	useMutation: () => mocks.suggest,
	useConvexConnectionState: () => mocks.connection,
}));
jest.mock("../../../convex/http-actions", () => ({
	CONVEX_SITE_URL: "https://x.convex.site",
	useConvexToken: () => async () => "token",
}));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: jest.fn(), success: jest.fn() }),
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mocks.confirm,
}));
jest.mock("../../location/position/use-current-position", () => ({
	useCurrentPosition: () => ({
		state: { status: "denied" },
		request: mocks.request,
	}),
}));
jest.mock("./scorecard-photo", () => ({
	pickScorecardPhoto: (...args: unknown[]) => mocks.pick(...args),
	photoBytes: async () => new ArrayBuffer(4),
}));
jest.mock("./suggest-club-model", () => ({
	...jest.requireActual("./suggest-club-model"),
	uploadPhoto: (...args: unknown[]) => mocks.upload(...args),
}));
type MockAction = { label: string; onPress: () => void; disabled?: boolean };

// The toolbar lives in the native navigator; render its buttons in place.
jest.mock("../../../ui/nav-header", () => {
	const { Pressable, Text } = jest.requireActual("react-native");
	return {
		NavHeader: ({ left, right }: { left?: MockAction; right?: MockAction }) => (
			<>
				{[left, right].map((a) =>
					a ? (
						<Pressable
							key={a.label}
							onPress={a.disabled ? undefined : a.onPress}
						>
							<Text>{a.label}</Text>
						</Pressable>
					) : null,
				)}
			</>
		),
	};
});
jest.mock("react-native-maps", () => {
	const { View } = jest.requireActual("react-native");
	return { __esModule: true, default: View };
});

beforeEach(() => {
	mocks.suggest.mockReset();
	mocks.upload.mockReset();
	mocks.pick.mockReset();
	mocks.confirm.mockReset();
	mocks.request.mockReset();
	mocks.openSettings.mockReset();
	mocks.connection = { hasEverConnected: true, isWebSocketConnected: true };
	jest.spyOn(Linking, "openSettings").mockImplementation(mocks.openSettings);
});

async function open(club = "") {
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<Stack />
					</LocaleProvider>
				</AppearanceProvider>
			),
			index: () => <Text>Picker</Text>,
			"suggest-club": () => <SuggestClubScreen initialClub={club} />,
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/suggest-club"));
}

function sendButton() {
	return screen.getByText("Send");
}

it("uploads the photo once, then sends with the same keys on a retry", async () => {
	await open("Noordwijkse Golfclub");
	mocks.pick.mockResolvedValue({ uri: "file:///card.jpg", uploadKey: "up-1" });
	await act(async () => fireEvent.press(screen.getByText("Choose photo")));
	expect(screen.getByText("Scorecard.jpg")).toBeTruthy();

	mocks.upload.mockResolvedValue("photo-1");
	mocks.suggest.mockRejectedValueOnce(new Error("offline"));
	await act(async () => fireEvent.press(sendButton()));
	expect(
		screen.getByText("Not sent. Check your connection and try again."),
	).toBeTruthy();

	mocks.suggest.mockResolvedValueOnce("s1");
	await act(async () => fireEvent.press(sendButton()));
	// The photo arrived the first time: the retry does not upload it again.
	expect(mocks.upload).toHaveBeenCalledTimes(1);
	expect(mocks.upload.mock.calls[0][0]).toMatchObject({
		uploadKey: "up-1",
		token: "token",
		siteUrl: "https://x.convex.site",
	});
	const [first, second] = mocks.suggest.mock.calls.map((c) => c[0]);
	expect(first).toMatchObject({
		club: "Noordwijkse Golfclub",
		photoId: "photo-1",
	});
	expect(second.submissionKey).toBe(first.submissionKey);
	expect(screen.getByText("Suggested")).toBeTruthy();
	expect(screen.getByText(/We ask Noordwijkse Golfclub/)).toBeTruthy();
});

it("shows a server refusal at its field and keeps the draft", async () => {
	await open("GC");
	mocks.suggest.mockRejectedValueOnce(
		new ConvexError({ code: "suggestionLocation" }),
	);
	await act(async () => fireEvent.press(sendButton()));
	expect(
		screen.getByText("Put the pin on a club in the Netherlands."),
	).toBeTruthy();
	expect(screen.getByDisplayValue("GC")).toBeTruthy();
	expect(mocks.upload).not.toHaveBeenCalled();
});

it("tells a location-off user how to place the pin", async () => {
	await open();
	expect(
		screen.getByText(
			"Location is off. Zoom in and move the map until the pin is on the club.",
		),
	).toBeTruthy();
});

it("says offline at once rather than holding the send", async () => {
	mocks.connection = { hasEverConnected: true, isWebSocketConnected: false };
	await open("GC");
	await act(async () => fireEvent.press(sendButton()));
	expect(mocks.suggest).not.toHaveBeenCalled();
	expect(
		screen.getByText("Not sent. Check your connection and try again."),
	).toBeTruthy();
});

it("gives up on a send Convex holds, so the user can resend", async () => {
	jest.useFakeTimers();
	try {
		await open("GC");
		mocks.suggest.mockReturnValueOnce(new Promise(() => {}));
		await act(async () => fireEvent.press(sendButton()));
		await act(async () => jest.advanceTimersByTime(30_000));
		expect(
			screen.getByText("Not sent. Check your connection and try again."),
		).toBeTruthy();
	} finally {
		jest.useRealTimers();
	}
});

it("opens Settings once location was refused for good", async () => {
	await open();
	mocks.request.mockResolvedValueOnce({ granted: false, canAskAgain: false });
	await act(async () =>
		fireEvent.press(screen.getByLabelText("Show my location")),
	);
	expect(mocks.openSettings).toHaveBeenCalled();

	mocks.request.mockResolvedValueOnce({ granted: false, canAskAgain: true });
	await act(async () =>
		fireEvent.press(screen.getByLabelText("Show my location")),
	);
	expect(mocks.openSettings).toHaveBeenCalledTimes(1);
});

it("puts a stalled photo upload under the same deadline, and aborts it", async () => {
	jest.useFakeTimers();
	try {
		await open("GC");
		mocks.pick.mockResolvedValue({
			uri: "file:///card.jpg",
			uploadKey: "up-1",
		});
		await act(async () => fireEvent.press(screen.getByText("Choose photo")));
		mocks.upload.mockReturnValueOnce(new Promise(() => {}));
		await act(async () => fireEvent.press(sendButton()));
		await act(async () => jest.advanceTimersByTime(30_000));
		expect(
			screen.getByText("Not sent. Check your connection and try again."),
		).toBeTruthy();
		expect(mocks.upload.mock.calls[0][0].signal.aborted).toBe(true);
		expect(mocks.suggest).not.toHaveBeenCalled();
	} finally {
		jest.useRealTimers();
	}
});

it("sends an edited draft under a new retry key", async () => {
	await open("GC A");
	mocks.suggest.mockRejectedValueOnce(new Error("offline"));
	await act(async () => fireEvent.press(sendButton()));
	await act(async () =>
		fireEvent.changeText(screen.getByDisplayValue("GC A"), "GC B"),
	);
	mocks.suggest.mockResolvedValueOnce("s2");
	await act(async () => fireEvent.press(sendButton()));
	const [first, second] = mocks.suggest.mock.calls.map((c) => c[0]);
	expect(second.club).toBe("GC B");
	expect(second.submissionKey).not.toBe(first.submissionKey);
	expect(screen.getByText(/We ask GC B/)).toBeTruthy();
});

it("uploads a photo again under a new key for an edited resend", async () => {
	await open("GC A");
	mocks.pick.mockResolvedValue({ uri: "file:///card.jpg", uploadKey: "up-1" });
	await act(async () => fireEvent.press(screen.getByText("Choose photo")));
	mocks.upload
		.mockResolvedValueOnce("photo-1")
		.mockResolvedValueOnce("photo-2");
	mocks.suggest.mockRejectedValueOnce(new Error("offline"));
	await act(async () => fireEvent.press(sendButton()));
	await act(async () =>
		fireEvent.changeText(screen.getByDisplayValue("GC A"), "GC B"),
	);
	mocks.suggest.mockResolvedValueOnce("s2");
	await act(async () => fireEvent.press(sendButton()));
	// The first send may have attached photo-1: the edit sends its own copy.
	expect(mocks.upload.mock.calls.map((c) => c[0].uploadKey)).toEqual([
		"up-1",
		expect.not.stringMatching(/^up-1$/),
	]);
	expect(mocks.suggest.mock.calls[1][0].photoId).toBe("photo-2");
});

it("reuses a photo the server refused the draft without attaching", async () => {
	await open("GC A");
	mocks.pick.mockResolvedValue({ uri: "file:///card.jpg", uploadKey: "up-1" });
	await act(async () => fireEvent.press(screen.getByText("Choose photo")));
	mocks.upload.mockResolvedValueOnce("photo-1");
	mocks.suggest.mockRejectedValueOnce(
		new ConvexError({ code: "suggestionClub" }),
	);
	await act(async () => fireEvent.press(sendButton()));
	await act(async () =>
		fireEvent.changeText(screen.getByDisplayValue("GC A"), "GC B"),
	);
	mocks.suggest.mockResolvedValueOnce("s2");
	await act(async () => fireEvent.press(sendButton()));
	// A refusal attaches nothing: the edit sends the same upload.
	expect(mocks.upload).toHaveBeenCalledTimes(1);
	const [first, second] = mocks.suggest.mock.calls.map((c) => c[0]);
	expect(second.photoId).toBe("photo-1");
	expect(second.submissionKey).not.toBe(first.submissionKey);
});

it("uploads again after an unchanged retry whose outcome is unknown", async () => {
	await open("GC A");
	mocks.pick.mockResolvedValue({ uri: "file:///card.jpg", uploadKey: "up-1" });
	await act(async () => fireEvent.press(screen.getByText("Choose photo")));
	mocks.upload
		.mockResolvedValueOnce("photo-1")
		.mockResolvedValueOnce("photo-2");
	mocks.suggest
		.mockRejectedValueOnce(new ConvexError({ code: "suggestionLimit" }))
		.mockRejectedValueOnce(new Error("offline"));
	await act(async () => fireEvent.press(sendButton()));
	// The retry may have attached photo-1 before the connection dropped.
	await act(async () => fireEvent.press(sendButton()));
	await act(async () =>
		fireEvent.changeText(screen.getByDisplayValue("GC A"), "GC B"),
	);
	mocks.suggest.mockResolvedValueOnce("s3");
	await act(async () => fireEvent.press(sendButton()));
	expect(mocks.upload).toHaveBeenCalledTimes(2);
	expect(mocks.suggest.mock.calls[2][0].photoId).toBe("photo-2");
});

it("locks the form while a send is under way", async () => {
	await open("GC A");
	let finish: (id: string) => void = () => {};
	mocks.suggest.mockReturnValueOnce(
		new Promise<string>((resolve) => {
			finish = resolve;
		}),
	);
	await act(async () => fireEvent.press(sendButton()));
	expect(screen.getByDisplayValue("GC A").props.editable).toBe(false);
	await act(async () => finish("s1"));
	expect(screen.getByText(/We ask GC A/)).toBeTruthy();
});

it("ignores a late refusal of a send that already timed out", async () => {
	jest.useFakeTimers();
	try {
		await open("GC A");
		mocks.pick.mockResolvedValue({
			uri: "file:///card.jpg",
			uploadKey: "up-1",
		});
		await act(async () => fireEvent.press(screen.getByText("Choose photo")));
		mocks.upload
			.mockResolvedValueOnce("photo-1")
			.mockResolvedValueOnce("photo-2");
		let refuseFirst: (error: unknown) => void = () => {};
		mocks.suggest
			.mockReturnValueOnce(
				new Promise((_, reject) => {
					refuseFirst = reject;
				}),
			)
			.mockReturnValueOnce(new Promise(() => {}));
		await act(async () => fireEvent.press(sendButton()));
		await act(async () => jest.advanceTimersByTime(30_000));
		await act(async () => fireEvent.press(sendButton()));
		// The first send answers late, while the second may be attaching photo-1.
		await act(async () =>
			refuseFirst(new ConvexError({ code: "suggestionLimit" })),
		);
		await act(async () => jest.advanceTimersByTime(30_000));
		await act(async () =>
			fireEvent.changeText(screen.getByDisplayValue("GC A"), "GC B"),
		);
		mocks.suggest.mockResolvedValueOnce("s3");
		await act(async () => fireEvent.press(sendButton()));
		expect(mocks.upload).toHaveBeenCalledTimes(2);
		expect(mocks.suggest.mock.calls[2][0].photoId).toBe("photo-2");
	} finally {
		jest.useRealTimers();
	}
});

it("waits for a photo being prepared before it sends", async () => {
	await open("GC A");
	let ready: (photo: unknown) => void = () => {};
	mocks.pick.mockReturnValueOnce(
		new Promise((resolve) => {
			ready = resolve;
		}),
	);
	await act(async () => fireEvent.press(screen.getByText("Choose photo")));
	await act(async () => fireEvent.press(sendButton()));
	expect(mocks.suggest).not.toHaveBeenCalled();
	await act(async () => ready({ uri: "file:///card.jpg", uploadKey: "up-1" }));
	mocks.upload.mockResolvedValueOnce("photo-1");
	mocks.suggest.mockResolvedValueOnce("s1");
	await act(async () => fireEvent.press(sendButton()));
	expect(mocks.suggest.mock.calls[0][0].photoId).toBe("photo-1");
});
