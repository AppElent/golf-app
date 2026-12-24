import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { LiveLinkScreen } from "./live-link-screen";
import { liveLinkTarget } from "./live-link-target";

const mockReplace = jest.fn();
const mockOpen = jest.fn();
const mockQuery = jest.fn();
let mockAuth = { isLoading: false, isAuthenticated: true };

jest.mock("expo-router", () => ({
	useRouter: () => ({ replace: mockReplace }),
	Redirect: ({ href }: { href: unknown }) => {
		const { Text } = jest.requireActual("react-native");
		return <Text>{`redirect ${JSON.stringify(href)}`}</Text>;
	},
}));
jest.mock("convex/react", () => ({
	useConvexAuth: () => mockAuth,
	useConvex: () => ({ query: mockQuery }),
}));
jest.mock("../../../convex/api", () => ({
	api: { competitions: { mineByCode: "mineByCode" } },
}));
jest.mock("../../profile/open-in-browser", () => ({
	openInBrowser: (...args: unknown[]) => mockOpen(...args),
}));

const open = (code: string | undefined) =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<LiveLinkScreen code={code} />
			</LocaleProvider>
		</AppearanceProvider>,
	);

beforeEach(() => {
	mockReplace.mockReset();
	mockOpen.mockReset().mockResolvedValue(undefined);
	mockQuery.mockReset();
	mockAuth = { isLoading: false, isAuthenticated: true };
});

it("opens the organiser's own competition on its manage screen", async () => {
	mockQuery.mockResolvedValue("c1");
	await open("K7M4QP");
	expect(mockQuery).toHaveBeenCalledWith("mineByCode", { code: "K7M4QP" });
	expect(
		await screen.findByText(
			`redirect ${JSON.stringify({
				pathname: "/competitions/[competitionId]",
				params: { competitionId: "c1" },
			})}`,
		),
	).toBeTruthy();
	expect(mockOpen).not.toHaveBeenCalled();
});

it("opens someone else's board in the browser, then goes home", async () => {
	mockQuery.mockResolvedValue(null);
	await open("K7M4QP");
	await act(async () => {});
	expect(mockOpen).toHaveBeenCalledTimes(1);
	expect(mockOpen.mock.calls[0][0]).toBe(
		"https://fairway.appelent.nl/live/K7M4QP",
	);
	expect(mockReplace).toHaveBeenCalledWith("/");
});

it("opens the board signed out without asking to sign in", async () => {
	mockAuth = { isLoading: false, isAuthenticated: false };
	await open("K7M4QP");
	await act(async () => {});
	expect(mockQuery).not.toHaveBeenCalled();
	expect(mockOpen.mock.calls[0][0]).toBe(
		"https://fairway.appelent.nl/live/K7M4QP",
	);
});

it("opens the board when the check fails", async () => {
	mockQuery.mockRejectedValue(new Error("offline"));
	await open("K7M4QP");
	await act(async () => {});
	expect(mockOpen).toHaveBeenCalledTimes(1);
});

it("waits for the session before deciding, with a way home", async () => {
	mockAuth = { isLoading: true, isAuthenticated: false };
	await open("K7M4QP");
	expect(screen.getByText("Opening the leaderboard…")).toBeTruthy();
	expect(mockOpen).not.toHaveBeenCalled();
	await fireEvent.press(screen.getByText("Go home"));
	expect(mockReplace).toHaveBeenCalledWith("/");
});

it("says so for a code that is not one, with a way home", async () => {
	await open("K7M4Q0");
	expect(
		screen.getByText("This link has no valid competition code."),
	).toBeTruthy();
	expect(mockQuery).not.toHaveBeenCalled();
	expect(mockOpen).not.toHaveBeenCalled();
	await fireEvent.press(screen.getByText("Go home"));
	expect(mockReplace).toHaveBeenCalledWith("/");
});

describe("liveLinkTarget", () => {
	const signedIn = { isLoading: false, isAuthenticated: true };
	it.each([
		[null, signedIn, undefined, "invalid"],
		[
			"K7M4QP",
			{ isLoading: true, isAuthenticated: false },
			undefined,
			"waiting",
		],
		[
			"K7M4QP",
			{ isLoading: false, isAuthenticated: false },
			undefined,
			"browser",
		],
		["K7M4QP", signedIn, undefined, "waiting"],
		["K7M4QP", signedIn, null, "browser"],
		["K7M4QP", signedIn, "c1", "manage"],
	] as const)("%s, %j, %s → %s", (code, auth, mine, kind) => {
		expect(liveLinkTarget({ code, auth, mine: mine as never }).kind).toBe(kind);
	});
});
