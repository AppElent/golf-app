import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import RoundSetupRoute from "../../../../app/(app)/(tabs)/(home)/setup/[courseId]";
import type { Id } from "../../../convex/api";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";

const COURSE = "course1" as Id<"courses">;

/** An own scorecard course of 9 holes; hole 9 still misses its SI. */
function mockDetail() {
	return {
		course: {
			_id: COURSE,
			_creationTime: 1,
			name: "Duinen",
			club: "Noordwijkse",
			city: "Noordwijk",
			ownerId: "u1",
		},
		suggested: false,
		tees: [
			{
				_id: "tee1",
				name: "Wit · heren",
				marker: "white",
				courseRating: 71.2,
				slopeRating: 131,
			},
		],
		holes: Array.from({ length: 9 }, (_, i) => ({
			ref: String(i + 1),
			number: i + 1,
			par: 4,
			...(i < 8 ? { strokeIndex: i + 1 } : {}),
		})),
		geometry: null,
	};
}

jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
jest.mock("@clerk/expo", () => ({
	useUser: () => ({ user: { firstName: "Eric" } }),
}));
jest.mock("convex/react", () => ({ useMutation: () => jest.fn() }));
jest.mock("../../../convex/query-cache", () => {
	const { getFunctionName } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	const detail = mockDetail();
	const answers: Record<string, unknown> = {
		"courses:get": detail,
		"settings:get": null,
		"rounds:lastTee": null,
		"rounds:recentGuests": [],
	};
	const answer = (ref: never, args?: unknown) =>
		args === "skip" ? undefined : answers[getFunctionName(ref)];
	return { useLiveQuery: answer, useQuery: answer };
});
// A simulated setup never shows the round in progress; it pulls in Sentry.
jest.mock("../components/round-in-progress", () => ({
	RoundInProgress: () => null,
}));
jest.mock("../../../feedback/haptics", () => ({
	haptics: new Proxy({}, { get: () => jest.fn() }),
}));
// The cross-platform rows, so the test can read and press them.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);

it("opens the card from a simulated setup, still simulated, at the first hole missing (APP-2372)", async () => {
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<Stack />
					</LocaleProvider>
				</AppearanceProvider>
			),
			index: () => <Text>Home</Text>,
			"setup/[courseId]": RoundSetupRoute,
			"scorecard/[courseId]": function Card() {
				const { courseId, resume, simulate } = useLocalSearchParams<{
					courseId: string;
					resume?: string;
					simulate?: string;
				}>();
				return (
					<Text>{`Card ${courseId} resume=${resume} simulate=${simulate}`}</Text>
				);
			},
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push(`/setup/${COURSE}?simulate=1`));
	expect(screen.getByText("Start simulation")).toBeTruthy();

	await act(async () => fireEvent.press(screen.getByText("Complete the card")));
	expect(
		await screen.findByText(`Card ${COURSE} resume=1 simulate=1`),
	).toBeTruthy();
});
