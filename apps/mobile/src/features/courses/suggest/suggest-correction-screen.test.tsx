import { act, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import type { Id } from "../../../convex/api";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { lightColors } from "../../../theme/tokens";
import { SuggestCorrectionScreen } from "./suggest-correction-screen";

jest.mock("../../../convex/api", () => {
	const { anyApi } =
		jest.requireActual<typeof import("convex/server")>("convex/server");
	return { api: anyApi };
});
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: () => ({ course: { name: "De Oosterhoutse" } }),
}));
jest.mock("convex/react", () => ({ useMutation: () => jest.fn() }));
jest.mock("../../../ui/toast", () => ({ useToast: () => ({}) }));

it("keeps its own header colour when content sits under it (APP-1542)", async () => {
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
			"suggest/[courseId]": () => (
				<SuggestCorrectionScreen courseId={"course" as Id<"courses">} />
			),
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/suggest/course"));
	// What iOS gets: it draws the light band only in a header without a colour.
	const [header] = screen.container.queryAll(
		(node) =>
			node.type === "RNSScreenStackHeaderConfig" &&
			node.props.title === "Suggest a correction",
	);
	expect(header.props).toMatchObject({
		backgroundColor: lightColors.bg,
		// Over the content, where the form's scroll view leaves room for it.
		translucent: true,
		hideShadow: true,
	});
});
