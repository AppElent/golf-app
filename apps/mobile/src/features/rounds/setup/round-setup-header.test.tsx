import { act, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import HomeStack from "../../../../app/(app)/(tabs)/(home)/_layout";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { lightColors } from "../../../theme/tokens";

/** What iOS gets for the header of the route called `title`. */
function header(title: string) {
	const [config] = screen.container.queryAll(
		(node) =>
			node.type === "RNSScreenStackHeaderConfig" && node.props.title === title,
	);
	return config.props;
}

it("gives round setup its own header colour, and Home its see-through large title (APP-1542)", async () => {
	await renderRouter(
		{
			_layout: () => (
				<AppearanceProvider>
					<LocaleProvider>
						<HomeStack />
					</LocaleProvider>
				</AppearanceProvider>
			),
			index: () => <Text>Home</Text>,
			"setup/[courseId]": () => <Text>Round setup</Text>,
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/setup/course"));
	expect(screen).toHavePathname("/setup/course");
	// iOS draws its light band only in a header without a colour.
	expect(header("setup/[courseId]")).toMatchObject({
		backgroundColor: lightColors.bg,
		translucent: false,
		hideShadow: true,
		largeTitle: false,
	});

	await act(async () => router.back());
	expect(header("index")).toMatchObject({
		translucent: true,
		largeTitle: true,
	});
});
