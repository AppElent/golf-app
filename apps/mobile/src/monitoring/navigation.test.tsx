import * as Sentry from "@sentry/react-native";
import { act } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { useNavigationBreadcrumbs } from "./navigation";

jest.mock("./init", () => ({ sentryEnabled: true }));

function Layout() {
	useNavigationBreadcrumbs();
	return <Stack />;
}

it("records route patterns without round ids or query values", async () => {
	await renderRouter(
		{
			_layout: Layout,
			index: () => null,
			"rounds/[roundId]": () => null,
		},
		{ initialUrl: "/" },
	);
	await act(async () => router.push("/rounds/example-round?source=example"));
	await act(async () => router.back());

	expect(jest.mocked(Sentry.addBreadcrumb).mock.calls).toEqual([
		[
			{
				category: "navigation",
				type: "navigation",
				data: { from: "/", to: "/rounds/[roundId]" },
			},
		],
		[
			{
				category: "navigation",
				type: "navigation",
				data: { from: "/rounds/[roundId]", to: "/" },
			},
		],
	]);
});
