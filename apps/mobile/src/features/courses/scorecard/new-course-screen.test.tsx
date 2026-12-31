import { act, fireEvent, screen } from "@testing-library/react-native";
import { ConvexError } from "convex/values";
import { router, Stack } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { NewCourseScreen } from "./new-course-screen";
import { forgetAllPendingWrites } from "./pending-writes";

const mocks = {
	create: jest.fn(),
	query: jest.fn(),
	userId: "u1",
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
	useConvex: () => ({ query: mocks.query }),
	useConvexConnectionState: () => mocks.connection,
}));
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ userId: mocks.userId }),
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
	forgetAllPendingWrites();
	mocks.create.mockReset();
	mocks.userId = "u1";
	// The course an earlier create made, unchanged.
	mocks.query.mockReset();
	mocks.query.mockImplementation(async () => liveCourse());
	mocks.confirm.mockReset();
	mocks.connection = { hasEverConnected: true, isWebSocketConnected: true };
});

function liveCourse(change: { name?: string; retired?: boolean } = {}) {
	return {
		course: { club: "Noordwijkse", name: "Duinen", ...change },
		holes: Array.from({ length: 18 }, (_, i) => ({ number: i + 1 })),
	};
}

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

async function fillDuinen() {
	await type("Course", "Duinen");
	await type("City", "Noordwijk");
}

it("waits for a create sent before leaving when the form opens again", async () => {
	await open("Noordwijkse");
	await fillDuinen();
	let answer: (id: string) => void = () => {};
	mocks.create.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	await continuePress();
	mocks.confirm.mockResolvedValue(true);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	expect(await screen.findByText("Picker")).toBeTruthy();

	await act(async () => router.push("/new-course"));
	await type("Club", "noordwijkse ");
	await fillDuinen();
	await continuePress();
	expect(mocks.create).toHaveBeenCalledTimes(1);
	await act(async () => answer("new1"));
	expect(await screen.findByText("Editor")).toBeTruthy();
});

it("offers the course an earlier create made, or knowingly makes another", async () => {
	await open("Noordwijkse");
	await fillDuinen();
	mocks.create.mockResolvedValueOnce("new1");
	await continuePress();
	expect(await screen.findByText("Editor")).toBeTruthy();

	await act(async () => router.push("/new-course"));
	await type("Club", "Noordwijkse");
	await fillDuinen();
	mocks.confirm.mockImplementation(
		async (o: { alternative?: { onPress: () => void } }) => {
			o.alternative?.onPress();
			return false;
		},
	);
	mocks.create.mockResolvedValueOnce("new2");
	await continuePress();
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({ title: "Open Duinen · 18 holes?" }),
	);
	expect(mocks.create).toHaveBeenCalledTimes(2);
});

it("holds a create's answer while Leave or Wait is open, and opens it after Wait", async () => {
	await open("Noordwijkse");
	await fillDuinen();
	let answer: (id: string) => void = () => {};
	mocks.create.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	await continuePress();
	let decide: (leave: boolean) => void = () => {};
	mocks.confirm.mockReturnValue(
		new Promise((resolve) => {
			decide = resolve;
		}),
	);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	await act(async () => answer("new1"));
	expect(screen.queryByText("Editor")).toBeNull();
	await act(async () => decide(false));
	expect(await screen.findByText("Editor")).toBeTruthy();
});

/** A create that made Duinen, then the form opened again with the same details. */
async function madeThenReopen() {
	await open("Noordwijkse");
	await fillDuinen();
	mocks.create.mockResolvedValueOnce("new1");
	await continuePress();
	expect(await screen.findByText("Editor")).toBeTruthy();
	await act(async () => router.push("/new-course"));
	await type("Club", "Noordwijkse");
	await fillDuinen();
	mocks.create.mockResolvedValueOnce("new2");
}

it("never offers another account's course after a sign-in on the same phone", async () => {
	await open("Noordwijkse");
	await fillDuinen();
	mocks.create.mockResolvedValueOnce("new1");
	await continuePress();
	expect(await screen.findByText("Editor")).toBeTruthy();

	mocks.userId = "u2";
	await act(async () => router.push("/new-course"));
	await type("Club", "Noordwijkse");
	await fillDuinen();
	mocks.create.mockResolvedValueOnce("new2");
	await continuePress();
	expect(mocks.confirm).not.toHaveBeenCalled();
	expect(mocks.create).toHaveBeenCalledTimes(2);
});

it("no longer offers a course renamed since its create", async () => {
	mocks.query.mockImplementation(async () => liveCourse({ name: "Bos" }));
	await madeThenReopen();
	await continuePress();
	expect(mocks.query).toHaveBeenCalledWith(expect.anything(), {
		courseId: "new1",
	});
	expect(mocks.confirm).not.toHaveBeenCalled();
	expect(mocks.create).toHaveBeenCalledTimes(2);
});

it("no longer offers a course deleted since its create", async () => {
	mocks.query.mockImplementation(async () => null);
	await madeThenReopen();
	await continuePress();
	expect(mocks.confirm).not.toHaveBeenCalled();
	expect(mocks.create).toHaveBeenCalledTimes(2);
});

it("keeps offering the course when it cannot check it", async () => {
	mocks.query.mockRejectedValue(new Error("offline"));
	await madeThenReopen();
	mocks.confirm.mockResolvedValue(false);
	await continuePress();
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({ title: "Open Duinen · 18 holes?" }),
	);
	expect(mocks.create).toHaveBeenCalledTimes(1);
});

it("opens the card once when the create answers while another tab is open", async () => {
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<NativeTabs>
							<NativeTabs.Trigger name="(home)" />
							<NativeTabs.Trigger name="stats" />
						</NativeTabs>
					</LocaleProvider>
				</AppearanceProvider>
			),
			"(home)/_layout": () => <Stack />,
			"(home)/index": () => <Text>Picker</Text>,
			"(home)/new-course": () => <NewCourseScreen initialClub="Noordwijkse" />,
			"(home)/scorecard/[courseId]": () => <Text>Editor</Text>,
			stats: () => <Text>Stats screen</Text>,
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/new-course"));
	await fillDuinen();
	let answer: (id: string) => void = () => {};
	mocks.create.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	await continuePress();
	await act(async () => router.navigate("/stats"));
	await act(async () => answer("new1"));
	expect(screen.getByText("Stats screen")).toBeTruthy();
	expect(screen.queryByText("Editor")).toBeNull();

	await act(async () => router.navigate("/new-course"));
	expect(await screen.findAllByText("Editor")).toHaveLength(1);
});

it("sends and asks nothing when the form is discarded while it checks an earlier course", async () => {
	let check: (live: ReturnType<typeof liveCourse> | null) => void = () => {};
	await madeThenReopen();
	mocks.query.mockReturnValue(
		new Promise((resolve) => {
			check = resolve;
		}),
	);
	await continuePress();
	mocks.confirm.mockResolvedValue(true);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	expect(mocks.confirm).toHaveBeenCalledWith(
		expect.objectContaining({ title: "Changes not saved" }),
	);
	expect(screen.queryByLabelText("Course")).toBeNull();
	await act(async () => check(null));
	expect(mocks.create).toHaveBeenCalledTimes(1);
	expect(mocks.confirm).toHaveBeenCalledTimes(1);
});

it("keeps the form read-only while it checks an earlier course", async () => {
	let check: (live: null) => void = () => {};
	await madeThenReopen();
	mocks.query.mockReturnValue(
		new Promise((resolve) => {
			check = resolve;
		}),
	);
	await continuePress();
	await type("Course", "Bos");
	await act(async () => check(null));
	expect(mocks.create).toHaveBeenCalledTimes(2);
	expect(mocks.create.mock.calls[1][0].name).toBe("Duinen");
});

it("sends one create when Continue is tapped twice while it checks an earlier course", async () => {
	let check: (live: null) => void = () => {};
	await madeThenReopen();
	mocks.query.mockReturnValue(
		new Promise((resolve) => {
			check = resolve;
		}),
	);
	await continuePress();
	await continuePress();
	await act(async () => check(null));
	expect(mocks.create).toHaveBeenCalledTimes(2);
});

it("waits for Discard or Keep editing when the check answers while that is asked", async () => {
	let check: (live: null) => void = () => {};
	await madeThenReopen();
	mocks.query.mockReturnValue(
		new Promise((resolve) => {
			check = resolve;
		}),
	);
	await continuePress();
	let decide: (discard: boolean) => void = () => {};
	mocks.confirm.mockReturnValueOnce(
		new Promise((resolve) => {
			decide = resolve;
		}),
	);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	await act(async () => check(null));
	expect(mocks.create).toHaveBeenCalledTimes(1);
	await act(async () => decide(true));
	expect(mocks.create).toHaveBeenCalledTimes(1);
	expect(screen.queryByLabelText("Course")).toBeNull();
});

it("goes on with the create after Keep editing", async () => {
	let check: (live: null) => void = () => {};
	await madeThenReopen();
	mocks.query.mockReturnValue(
		new Promise((resolve) => {
			check = resolve;
		}),
	);
	await continuePress();
	let decide: (discard: boolean) => void = () => {};
	mocks.confirm.mockReturnValueOnce(
		new Promise((resolve) => {
			decide = resolve;
		}),
	);
	await act(async () => fireEvent.press(screen.getByText("Cancel")));
	await act(async () => check(null));
	await act(async () => decide(false));
	expect(mocks.create).toHaveBeenCalledTimes(2);
});
