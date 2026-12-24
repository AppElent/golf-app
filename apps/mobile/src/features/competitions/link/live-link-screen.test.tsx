import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Linking } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { pendingLink, rememberPendingLink } from "../../../lib/pending-link";
import { AppearanceProvider } from "../../../theme";
import { LiveLinkScreen, webBoardUrl } from "./live-link-screen";
import { liveLinkTarget } from "./live-link-target";

const mockReplace = jest.fn();
const mockQuery = jest.fn();
const mockAlert = jest.fn();
let mockAuth = { isLoading: false, isAuthenticated: true };
let mockSignedIn: boolean | undefined = true;
let mockFocused = true;

jest.mock("expo-router", () => ({
	useRouter: () => ({ replace: mockReplace }),
	// Runs while focused, and again on focus, like Expo Router's.
	useFocusEffect: (effect: () => undefined | (() => void)) => {
		const { useEffect } = jest.requireActual<typeof import("react")>("react");
		const focused = mockFocused;
		useEffect(() => (focused ? effect() : undefined), [effect, focused]);
	},
	Redirect: ({ href }: { href: unknown }) => {
		const { Text } = jest.requireActual("react-native");
		return <Text>{`redirect ${JSON.stringify(href)}`}</Text>;
	},
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ isSignedIn: mockSignedIn }),
}));
jest.mock("convex/react", () => ({
	useConvexAuth: () => mockAuth,
	useConvex: () => ({ query: mockQuery }),
}));
jest.mock("../../../convex/api", () => ({
	api: { competitions: { mineByCode: "mineByCode" } },
}));
jest.mock("../../../monitoring/native-presentation", () => ({
	showAlert: (...args: unknown[]) => mockAlert(...args),
}));

const BOARD = "https://fairway.appelent.nl/live/K7M4QP?open=web";
const MANAGE = `redirect ${JSON.stringify({
	pathname: "/competitions/[competitionId]",
	params: { competitionId: "c1" },
})}`;

const tree = (code: string | undefined, resume = false) => (
	<AppearanceProvider>
		<LocaleProvider>
			<LiveLinkScreen code={code} resume={resume} />
		</LocaleProvider>
	</AppearanceProvider>
);
const open = (code: string | undefined, resume = false) =>
	render(tree(code, resume));

let openURL: jest.SpyInstance;
beforeEach(() => {
	mockReplace.mockReset();
	mockQuery.mockReset();
	mockAlert.mockReset();
	mockAuth = { isLoading: false, isAuthenticated: true };
	mockSignedIn = true;
	mockFocused = true;
	rememberPendingLink(null);
	openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});
afterEach(() => openURL.mockRestore());

it("opens the organiser's own competition on its manage screen", async () => {
	mockQuery.mockResolvedValue("c1");
	await open("K7M4QP");
	expect(mockQuery).toHaveBeenCalledWith("mineByCode", { code: "K7M4QP" });
	expect(await screen.findByText(MANAGE)).toBeTruthy();
	expect(openURL).not.toHaveBeenCalled();
});

it("opens someone else's board in the browser, then goes home", async () => {
	mockQuery.mockResolvedValue(null);
	await open("K7M4QP");
	await act(async () => {});
	expect(openURL).toHaveBeenCalledTimes(1);
	expect(openURL).toHaveBeenCalledWith(BOARD);
	expect(mockReplace).toHaveBeenCalledWith("/");
	expect(pendingLink()).toBeNull();
});

it("opens the board signed out, and holds the link for sign-in", async () => {
	mockSignedIn = false;
	mockAuth = { isLoading: false, isAuthenticated: false };
	await open("K7M4QP");
	await act(async () => {});
	expect(mockQuery).not.toHaveBeenCalled();
	expect(openURL).toHaveBeenCalledWith(BOARD);
	expect(pendingLink()).toBe("/live/K7M4QP?resume=1");
});

it("takes the organiser to their competition after sign-in", async () => {
	rememberPendingLink("/live/K7M4QP?resume=1");
	mockQuery.mockResolvedValue("c1");
	await open("K7M4QP", true);
	expect(await screen.findByText(MANAGE)).toBeTruthy();
	expect(pendingLink()).toBeNull();
});

it("does not reopen the board after sign-in for anyone else", async () => {
	rememberPendingLink("/live/K7M4QP?resume=1");
	mockQuery.mockResolvedValue(null);
	await open("K7M4QP", true);
	await act(async () => {});
	expect(openURL).not.toHaveBeenCalled();
	expect(mockReplace).toHaveBeenCalledWith("/");
	expect(pendingLink()).toBeNull();
});

it("does nothing while another screen is on top, and acts on focus", async () => {
	mockFocused = false;
	mockQuery.mockResolvedValue(null);
	await open("K7M4QP");
	await act(async () => {});
	expect(mockQuery).not.toHaveBeenCalled();
	expect(openURL).not.toHaveBeenCalled();
	expect(mockReplace).not.toHaveBeenCalled();
	mockFocused = true;
	await screen.rerender(tree("K7M4QP"));
	await act(async () => {});
	expect(openURL).toHaveBeenCalledWith(BOARD);
});

it("ignores a late answer once it loses focus", async () => {
	let answer: (id: string | null) => void = () => {};
	mockQuery.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	await open("K7M4QP");
	// A newer link opens on top before this one's answer arrives.
	mockFocused = false;
	await screen.rerender(tree("K7M4QP"));
	await act(async () => answer(null));
	expect(openURL).not.toHaveBeenCalled();
	expect(mockReplace).not.toHaveBeenCalled();
});

it("opens the board when the check fails", async () => {
	mockQuery.mockRejectedValue(new Error("offline"));
	await open("K7M4QP");
	await act(async () => {});
	expect(openURL).toHaveBeenCalledTimes(1);
});

it("says so when the browser cannot open the board", async () => {
	mockQuery.mockResolvedValue(null);
	openURL.mockRejectedValue(new Error("no browser"));
	await open("K7M4QP");
	await act(async () => {});
	expect(mockAlert).toHaveBeenCalledTimes(1);
});

it("waits while Convex repairs a signed-in session, never the browser", async () => {
	mockAuth = { isLoading: false, isAuthenticated: false };
	await open("K7M4QP");
	await act(async () => {});
	expect(openURL).not.toHaveBeenCalled();
	expect(screen.getByText("Opening the leaderboard…")).toBeTruthy();
	// The session recovers: the organiser still lands on manage.
	mockAuth = { isLoading: false, isAuthenticated: true };
	mockQuery.mockResolvedValue("c1");
	await screen.rerender(tree("K7M4QP"));
	expect(await screen.findByText(MANAGE)).toBeTruthy();
	expect(openURL).not.toHaveBeenCalled();
});

it("keeps its first answer when the session changes later", async () => {
	mockQuery.mockResolvedValue("c1");
	await open("K7M4QP");
	expect(await screen.findByText(MANAGE)).toBeTruthy();
	mockAuth = { isLoading: false, isAuthenticated: false };
	await screen.rerender(tree("K7M4QP"));
	await act(async () => {});
	expect(screen.getByText(MANAGE)).toBeTruthy();
	expect(openURL).not.toHaveBeenCalled();
});

it("waits for the session before deciding, with a way home", async () => {
	mockSignedIn = undefined;
	mockAuth = { isLoading: true, isAuthenticated: false };
	await open("K7M4QP");
	expect(screen.getByText("Opening the leaderboard…")).toBeTruthy();
	expect(openURL).not.toHaveBeenCalled();
	await fireEvent.press(screen.getByText("Go home"));
	expect(mockReplace).toHaveBeenCalledWith("/");
});

it("says so for a code that is not one, with a way home", async () => {
	await open("K7M4Q0");
	expect(
		screen.getByText("This link has no valid competition code."),
	).toBeTruthy();
	expect(mockQuery).not.toHaveBeenCalled();
	expect(openURL).not.toHaveBeenCalled();
	await fireEvent.press(screen.getByText("Go home"));
	expect(mockReplace).toHaveBeenCalledWith("/");
});

it("builds the board link the app leaves to the browser", () => {
	expect(webBoardUrl("K7M4QP")).toBe(BOARD);
});

describe("liveLinkTarget", () => {
	const ready = { isLoading: false, isAuthenticated: true };
	const lapsed = { isLoading: false, isAuthenticated: false };
	const loading = { isLoading: true, isAuthenticated: false };
	it.each([
		[null, true, ready, undefined, false, "invalid"],
		["K7M4QP", undefined, loading, undefined, false, "waiting"],
		["K7M4QP", false, lapsed, undefined, false, "browser"],
		["K7M4QP", false, lapsed, undefined, true, "home"],
		["K7M4QP", true, loading, undefined, false, "waiting"],
		["K7M4QP", true, lapsed, undefined, false, "waiting"],
		["K7M4QP", true, ready, undefined, false, "waiting"],
		["K7M4QP", true, ready, null, false, "browser"],
		["K7M4QP", true, ready, null, true, "home"],
		["K7M4QP", true, ready, "c1", false, "manage"],
		["K7M4QP", true, ready, "c1", true, "manage"],
	] as const)(
		"%s, signed in %s, %j, %s, resume %s → %s",
		(code, signedIn, auth, mine, resume, kind) => {
			expect(
				liveLinkTarget({ code, signedIn, auth, mine: mine as never, resume })
					.kind,
			).toBe(kind);
		},
	);
});
