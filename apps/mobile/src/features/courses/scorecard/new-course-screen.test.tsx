import { act, fireEvent, screen } from "@testing-library/react-native";
import { ConvexError } from "convex/values";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { NewCourseScreen } from "./new-course-screen";

type Listed = {
	_id: string;
	_creationTime: number;
	name: string;
	club?: string;
	ownerId?: string;
};

const mocks = {
	create: jest.fn(),
	confirm: jest.fn(),
	query: jest.fn(),
	list: [] as Listed[],
	connection: { hasEverConnected: true, isWebSocketConnected: true },
};

jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
jest.mock("convex/react", () => ({
	useMutation: () => mocks.create,
	useConvex: () => ({ query: mocks.query }),
	useConvexConnectionState: () => mocks.connection,
}));
jest.mock("../../../convex/query-cache", () => ({
	useQuery: () => mocks.list,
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
	mocks.query.mockReset();
	mocks.list = [];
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

it("offers the course a lost answer made instead of making a second one", async () => {
	mocks.list = [{ _id: "old", _creationTime: 1, name: "Old", ownerId: "u1" }];
	await open("Noordwijkse");
	await type("Course", "Duinen");
	await type("City", "Noordwijk");
	mocks.create.mockRejectedValueOnce(new Error("Connection lost"));
	await continuePress();
	expect(mocks.create).toHaveBeenCalledTimes(1);

	mocks.query.mockImplementation(async (_ref: unknown, args: object) =>
		"courseId" in args
			? { holes: Array.from({ length: 18 }, (_, i) => ({ number: i + 1 })) }
			: [
					...mocks.list,
					{
						_id: "made",
						_creationTime: 2,
						name: "Duinen",
						club: "Noordwijkse",
						ownerId: "u1",
					},
				],
	);
	mocks.confirm.mockResolvedValue(true);
	await continuePress();
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({ title: "Open Duinen 18 holes?" }),
	);
	expect(mocks.create).toHaveBeenCalledTimes(1);
	expect(await screen.findByText("Editor")).toBeTruthy();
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
