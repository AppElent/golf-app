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
let mockUnits = "m";
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
	useLocalSearchParams: () => ({ clubId: "saved" }),
	useRouter: () => ({ back: mockBack }),
}));
jest.mock("../../../convex/api", () => ({
	api: { clubs: { list: "clubs" }, shots: {}, settings: { get: "settings" } },
}));
jest.mock("../../../convex/query-cache", () => ({
	useLiveQuery: (query: string) =>
		query === "clubs"
			? [
					{
						_id: "saved",
						name: "3w",
						carryMeters: mockUnits === "yd" ? 150 : 180,
					},
				]
			: query === "settings"
				? { units: mockUnits }
				: [],
}));
jest.mock("convex/react", () => ({
	useConvexConnectionState: () => ({ isWebSocketConnected: true }),
	useMutation: () => mockUpdate,
}));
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
	});
});

it("blocks a short total and lets the golfer correct it without losing carry", async () => {
	mockUpdate.mockClear();
	await openEditor();
	const field = screen.getByPlaceholderText("Optional");
	await fireEvent.changeText(field, "170");
	await fireEvent.press(screen.getByText("Save"));
	expect(screen.getByText(/Total cannot be shorter/)).toBeTruthy();
	expect(mockUpdate).not.toHaveBeenCalled();
	await fireEvent.changeText(field, "195");
	await fireEvent.press(screen.getByText("Save"));
	expect(mockUpdate).toHaveBeenCalledWith({
		clubId: "saved",
		totalMeters: 195,
		expected: { carryMeters: 180 },
	});
});

it("accepts a total equal to the displayed carry in yards", async () => {
	mockUnits = "yd";
	try {
		mockUpdate.mockClear();
		await openEditor();
		await fireEvent.changeText(screen.getByPlaceholderText("Optional"), "164");
		await fireEvent.press(screen.getByText("Save"));
		expect(mockUpdate).toHaveBeenCalledWith(
			expect.objectContaining({ totalMeters: 150 }),
		);
	} finally {
		mockUnits = "m";
	}
});
