import { act, fireEvent, screen } from "@testing-library/react-native";
import { ConvexError } from "convex/values";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { NewCourseScreen } from "./new-course-screen";

const mocks = {
	create: jest.fn(),
	confirm: jest.fn(),
	connection: { hasEverConnected: true, isWebSocketConnected: true },
};

jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
jest.mock("convex/react", () => ({
	useMutation: () => mocks.create,
	useConvexConnectionState: () => mocks.connection,
}));
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mocks.confirm,
}));
// The cross-platform control, so the test can press a choice by its text.
jest.mock("../../../ui/segmented", () =>
	jest.requireActual("../../../ui/segmented.tsx"),
);
type MockAction = { label: string; onPress: () => void; disabled?: boolean };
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

beforeEach(() => {
	mocks.create.mockReset();
	mocks.confirm.mockReset();
	mocks.connection = { hasEverConnected: true, isWebSocketConnected: true };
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
			"new-course": () => <NewCourseScreen initialClub={club} />,
			"scorecard/[courseId]": () => <Text>Editor</Text>,
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/new-course"));
}

const type = async (label: string, value: string) =>
	act(async () => fireEvent.changeText(screen.getByLabelText(label), value));
const continuePress = async () =>
	act(async () => fireEvent.press(screen.getByText("Continue")));

it("says what is missing at the field and sends nothing", async () => {
	await open("Noordwijkse");
	await continuePress();
	expect(mocks.create).not.toHaveBeenCalled();
	expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
});

it("creates the course and opens its card", async () => {
	await open("Noordwijkse");
	await type("Course", "Duinen");
	await type("City", "Noordwijk");
	await act(async () => fireEvent.press(screen.getByText("9")));
	mocks.create.mockResolvedValue("new1");
	await continuePress();
	expect(mocks.create).toHaveBeenCalledWith({
		club: "Noordwijkse",
		name: "Duinen",
		city: "Noordwijk",
		holeCount: 9,
		suggest: true,
	});
	expect(await screen.findByText("Editor")).toBeTruthy();
});

it("sends nothing while offline", async () => {
	mocks.connection = { hasEverConnected: true, isWebSocketConnected: false };
	await open("Noordwijkse");
	await type("Course", "Duinen");
	await type("City", "Noordwijk");
	await continuePress();
	expect(mocks.create).not.toHaveBeenCalled();
	expect(
		screen.getByText("Not created. Check your connection and try again."),
	).toBeTruthy();
});

it("waits for the one create when its answer is late, and never sends another", async () => {
	jest.useFakeTimers();
	try {
		await open("Noordwijkse");
		await type("Course", "Duinen");
		await type("City", "Noordwijk");
		let answer: (id: string) => void = () => {};
		mocks.create.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		await continuePress();
		await act(async () => jest.advanceTimersByTime(20_000));
		expect(
			screen.getByText(
				"No answer yet. The course opens here as soon as it comes in; nothing is made twice.",
			),
		).toBeTruthy();

		// Neither Continue, an offline blip nor a changed hole count sends a second.
		mocks.connection = { hasEverConnected: true, isWebSocketConnected: false };
		await continuePress();
		await act(async () => fireEvent.press(screen.getByText("9")));
		expect(mocks.create).toHaveBeenCalledTimes(1);
		expect(mocks.create.mock.calls[0][0].holeCount).toBe(18);

		await act(async () => answer("new1"));
		expect(await screen.findByText("Editor")).toBeTruthy();
	} finally {
		jest.useRealTimers();
	}
});

it("asks before leaving while the create is out, and opens nothing after", async () => {
	await open("Noordwijkse");
	await type("Course", "Duinen");
	await type("City", "Noordwijk");
	let answer: (id: string) => void = () => {};
	mocks.create.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	await continuePress();
	mocks.confirm.mockResolvedValue(true);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({ title: "Still creating the course" }),
	);
	expect(await screen.findByText("Picker")).toBeTruthy();
	await act(async () => answer("new1"));
	expect(screen.queryByText("Editor")).toBeNull();
});

it("shows the server's refusal at the field", async () => {
	await open("Noordwijkse");
	await type("Course", "Duinen");
	await type("City", "Noordwijk");
	mocks.create.mockRejectedValue(new ConvexError({ code: "tooManyCourses" }));
	await continuePress();
	expect(mocks.create).toHaveBeenCalledTimes(1);
	expect(screen.queryByText("Editor")).toBeNull();
});

it("asks before Cancel throws the typed details away", async () => {
	await open();
	await type("Course", "Duinen");
	mocks.confirm.mockResolvedValue(true);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({ title: "Changes not saved" }),
	);
	expect(await screen.findByText("Picker")).toBeTruthy();
});
