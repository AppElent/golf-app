import {
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { ClubEditorScreen } from "./club-editor-screen";

const mockUpdate = jest.fn(async () => undefined);
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
	useLocalSearchParams: () => ({ clubId: "saved" }),
	useRouter: () => ({ back: mockBack }),
}));
jest.mock("../../../convex/api", () => ({ api: { clubs: {}, shots: {} } }));
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: () => [{ _id: "saved", name: "3w", carryMeters: 180 }],
	useQuery: () => [],
}));
jest.mock("convex/react", () => ({ useMutation: () => mockUpdate }));
jest.mock("react-native-safe-area-context", () => ({
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("../../../ui/nav-header", () => {
	const { Button } = jest.requireActual("react-native");
	return {
		NavHeader: ({
			right,
		}: {
			right: { label: string; onPress: () => void };
		}) => <Button title={right.label} onPress={right.onPress} />,
	};
});

const openEditor = () =>
	render(
		<AppearanceProvider>
			<LocaleProvider>
				<ClubEditorScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);

it("previews only the draft, restores the saved kind on reopen and saves without a type", async () => {
	const editor = await openEditor();
	expect(screen.getByText("Wood")).toBeTruthy();
	await fireEvent.changeText(screen.getByDisplayValue("3w"), "Rescue 4");
	expect(screen.getByText("Hybrid")).toBeTruthy();
	await editor.unmount();
	expect(mockUpdate).not.toHaveBeenCalled();
	await openEditor();
	expect(screen.getByText("Wood")).toBeTruthy();
	await fireEvent.changeText(screen.getByDisplayValue("3w"), "Chipper");
	expect(screen.getByText("Other")).toBeTruthy();
	await fireEvent.press(screen.getByText("Save"));
	await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
	expect(mockUpdate).toHaveBeenCalledWith({
		clubId: "saved",
		name: "Chipper",
		carryMeters: 180,
	});
});
