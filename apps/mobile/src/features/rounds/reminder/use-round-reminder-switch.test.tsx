/**
 * Profile's reminder switch shows whether a reminder can arrive (APP-2101):
 * off after "Not now" at Play's ask or a system refusal, although the
 * preference is on; switching it on asks the system or points to Settings.
 */
import { act, renderHook } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import Storage from "expo-sqlite/kv-store";
import type { ReactNode } from "react";
import { AppState, type AppStateStatus, Linking } from "react-native";
import { LocaleProvider } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import {
	askReminderPermissionOnce,
	readReminderPermission,
	remindersOn,
	setRemindersOn,
} from "./round-reminder";
import { useRoundReminderSwitch } from "./use-round-reminder-switch";

const mockToastError = jest.fn();
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: mockToastError }),
}));
jest.mock("../../../monitoring/native-presentation", () => ({
	showAlert: jest.fn(),
}));

const N = jest.mocked(Notifications);
type Permission = Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;
const GRANTED = { granted: true, canAskAgain: true, status: "granted" };
const UNDETERMINED = {
	granted: false,
	canAskAgain: true,
	status: "undetermined",
};
const DENIED = { granted: false, canAskAgain: false, status: "denied" };

const wrapper = ({ children }: { children: ReactNode }) => (
	<LocaleProvider>{children}</LocaleProvider>
);

async function settle() {
	for (let i = 0; i < 5; i++) {
		await act(() => new Promise<void>((resolve) => setImmediate(resolve)));
	}
}

async function mount() {
	const view = await renderHook(() => useRoundReminderSwitch(), { wrapper });
	await settle();
	return view;
}

/** Play's ask after a round left open, answered "Not now". */
async function notNowAtPlay() {
	await askReminderPermissionOnce(async () => false, "c");
}

let onAppState: ((state: AppStateStatus) => void) | undefined;

beforeEach(async () => {
	jest.clearAllMocks();
	jest
		.spyOn(AppState, "addEventListener")
		.mockImplementation((_type, listener) => {
			onAppState = listener;
			return { remove: jest.fn() } as never;
		});
	(Storage as unknown as { __clear: () => void }).__clear();
	setRemindersOn(true);
	N.getPermissionsAsync.mockResolvedValue(UNDETERMINED as Permission);
	await readReminderPermission();
});

afterEach(() => {
	jest.restoreAllMocks();
});

it("reads off after 'Not now' at Play, although the preference is on", async () => {
	await notNowAtPlay();
	const { result } = await mount();
	expect(remindersOn()).toBe(true);
	expect(result.current.on).toBe(false);
});

it("switched on after 'Not now', asks the system and reads on when allowed", async () => {
	await notNowAtPlay();
	const { result } = await mount();
	N.requestPermissionsAsync.mockResolvedValueOnce(GRANTED as Permission);
	N.getPermissionsAsync.mockResolvedValue(UNDETERMINED as Permission);
	await act(async () => result.current.setOn(true));
	await settle();
	expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1);
	expect(result.current.on).toBe(true);
	expect(showAlert).not.toHaveBeenCalled();
});

it("reads off when the system said no, and switching on points to Settings", async () => {
	N.getPermissionsAsync.mockResolvedValue(DENIED as Permission);
	const { result } = await mount();
	expect(result.current.on).toBe(false);

	const openSettings = jest
		.spyOn(Linking, "openSettings")
		.mockResolvedValue(undefined);
	await act(async () => result.current.setOn(true));
	await settle();
	expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
	expect(result.current.on).toBe(false);
	const buttons = jest.mocked(showAlert).mock.calls[0]?.[2] ?? [];
	expect(buttons.map((b) => b.text)).toEqual(["Cancel", "Settings"]);
	buttons[1]?.onPress?.();
	expect(openSettings).toHaveBeenCalled();
});

it("reads on again when the app comes back with the permission from Settings", async () => {
	N.getPermissionsAsync.mockResolvedValue(DENIED as Permission);
	const { result } = await mount();
	expect(result.current.on).toBe(false);

	N.getPermissionsAsync.mockResolvedValue(GRANTED as Permission);
	await act(async () => onAppState?.("active"));
	await settle();
	expect(result.current.on).toBe(true);
});

it("reads on with the permission granted, and off once turned off", async () => {
	N.getPermissionsAsync.mockResolvedValue(GRANTED as Permission);
	const { result } = await mount();
	expect(result.current.on).toBe(true);
	await act(async () => result.current.setOn(false));
	expect(result.current.on).toBe(false);
	expect(remindersOn()).toBe(false);
	expect(N.requestPermissionsAsync).not.toHaveBeenCalled();
});

it("says where to allow it when Settings does not open", async () => {
	N.getPermissionsAsync.mockResolvedValue(DENIED as Permission);
	const { result } = await mount();
	jest.spyOn(Linking, "openSettings").mockRejectedValue(new Error("no"));
	await act(async () => result.current.setOn(true));
	await settle();
	const buttons = jest.mocked(showAlert).mock.calls[0]?.[2] ?? [];
	await act(async () => buttons[1]?.onPress?.());
	await settle();
	expect(mockToastError).toHaveBeenCalledWith(
		"Allow notifications for Fairway in Settings to get this reminder.",
	);
});
