/** The native store is absent in Jest; a map lets a written value read back. */
jest.mock("expo-sqlite/kv-store", () => {
	const store = new Map<string, string>();
	return {
		__esModule: true,
		default: {
			getItemSync: (key: string) => store.get(key) ?? null,
			setItemSync: (key: string, value: string) => {
				store.set(key, value);
			},
			removeItemSync: (key: string) => {
				store.delete(key);
			},
			getAllKeysSync: () => [...store.keys()],
			/** Tests only: start from an empty store. */
			__clear: () => store.clear(),
		},
	};
});

/**
 * The native Sentry SDK does not load in Jest. Shake-to-report and the
 * presentation wrappers call into it from screens' modules.
 */
jest.mock("@sentry/react-native", () => ({
	enableFeedbackOnShake: jest.fn(),
	disableFeedbackOnShake: jest.fn(),
	showFeedbackForm: jest.fn(),
	captureException: jest.fn(),
	addBreadcrumb: jest.fn(),
}));

/**
 * The native notifications module does not load in Jest. The open-round
 * reminder (APP-2062) schedules through it from the signed-in shell.
 */
jest.mock("expo-notifications", () => ({
	AndroidImportance: { DEFAULT: 3 },
	SchedulableTriggerInputTypes: { DATE: "date" },
	DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
	setNotificationHandler: jest.fn(),
	setNotificationChannelAsync: jest.fn(async () => null),
	scheduleNotificationAsync: jest.fn(async () => "open-round"),
	cancelScheduledNotificationAsync: jest.fn(async () => {}),
	dismissNotificationAsync: jest.fn(async () => {}),
	getPermissionsAsync: jest.fn(async () => ({
		granted: false,
		canAskAgain: true,
		status: "undetermined",
	})),
	requestPermissionsAsync: jest.fn(async () => ({
		granted: true,
		canAskAgain: true,
		status: "granted",
	})),
	useLastNotificationResponse: jest.fn(() => undefined),
	clearLastNotificationResponse: jest.fn(),
}));
