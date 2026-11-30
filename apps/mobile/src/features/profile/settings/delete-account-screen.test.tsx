import { fireEvent, render, screen } from "@testing-library/react-native";
import { LocaleProvider } from "../../../i18n";
import { AppearanceProvider } from "../../../theme";
import { DeleteAccountScreen } from "./delete-account-screen";

const mockDeleteMyData = jest.fn(async (_args: unknown) => ({ done: true }));
const mockSignOut = jest.fn(async () => {});
const mockDeleteUser = jest.fn(async () => {});
const mockReload = jest.fn(async () => {});
const mockCheckAuthorization = jest.fn((_params: unknown) => true);
const mockConfirm = jest.fn(async (_options: { title: string }) => true);
const mockToastError = jest.fn((_message: string) => {});
const mockClearLastKnown = jest.fn();
let mockLiveUserId = "user_golfer";
/** The session's sign-in age; a reload from the server replaces it. */
let mockFva: readonly number[] = [1, -1];

jest.mock("convex/react", () => ({ useMutation: () => mockDeleteMyData }));
jest.mock("@clerk/expo", () => {
	// One live client, as Clerk's: its user can change under it.
	const clerk = {
		get user() {
			return { id: mockLiveUserId, delete: mockDeleteUser };
		},
		session: {
			id: "sess_1",
			get factorVerificationAge() {
				return mockFva;
			},
			reload: () => mockReload(),
			checkAuthorization: (params: unknown) => mockCheckAuthorization(params),
		},
	};
	return {
		useAuth: () => ({ signOut: mockSignOut }),
		useClerk: () => clerk,
		useUser: () => ({ user: { id: "user_golfer", delete: mockDeleteUser } }),
	};
});
jest.mock("../../../ui/confirm-dialog", () => ({
	useConfirm: () => mockConfirm,
}));
jest.mock("../../../ui/toast", () => ({
	useToast: () => ({ error: mockToastError }),
}));
jest.mock("../../../convex/last-known", () => ({
	clearLastKnown: () => mockClearLastKnown(),
}));
jest.mock("../../../monitoring/native-presentation", () => ({
	showAlert: jest.fn(),
}));
// The React Native drawing of the rows: the SwiftUI one has no queryable text.
jest.mock("../../../ui/inset-list", () =>
	jest.requireActual("../../../ui/inset-list.tsx"),
);
jest.mock("expo-router", () => ({ Stack: { Screen: () => null } }));

beforeEach(() => {
	jest.clearAllMocks();
	mockLiveUserId = "user_golfer";
	mockReload.mockImplementation(async () => {
		mockFva = [0, -1];
	});
	mockCheckAuthorization.mockReturnValue(true);
	mockConfirm.mockResolvedValue(true);
});

async function deleteWhole() {
	await render(
		<AppearanceProvider>
			<LocaleProvider>
				<DeleteAccountScreen />
			</LocaleProvider>
		</AppearanceProvider>,
	);
	await fireEvent.press(
		screen.getByRole("button", { name: /delete my whole appelent account/i }),
	);
}

const nothingDeleted = () => {
	expect(mockDeleteMyData).not.toHaveBeenCalled();
	expect(mockClearLastKnown).not.toHaveBeenCalled();
	expect(mockDeleteUser).not.toHaveBeenCalled();
};

describe("DeleteAccountScreen", () => {
	it("a recent sign-in deletes the data, then the Clerk user", async () => {
		await deleteWhole();
		expect(mockCheckAuthorization).toHaveBeenCalledWith({
			reverification: { level: "second_factor", afterMinutes: 5 },
		});
		expect(mockDeleteMyData).toHaveBeenCalledWith({
			expectedSubject: "user_golfer",
		});
		expect(mockDeleteUser).toHaveBeenCalledTimes(1);
		expect(mockDeleteMyData.mock.invocationCallOrder[0]).toBeLessThan(
			mockDeleteUser.mock.invocationCallOrder[0],
		);
	});

	it("an old sign-in deletes nothing and offers to sign in again", async () => {
		mockCheckAuthorization.mockReturnValue(false);
		await deleteWhole();
		nothingDeleted();
		expect(mockConfirm).toHaveBeenLastCalledWith(
			expect.objectContaining({
				title: "Sign in again to delete",
				message: expect.stringMatching(/nothing was deleted/i),
				confirmLabel: "Sign out",
			}),
		);
		expect(mockSignOut).toHaveBeenCalledTimes(1);
	});

	it("cancelling the sign-in prompt deletes nothing and stays signed in", async () => {
		mockCheckAuthorization.mockReturnValue(false);
		mockConfirm
			.mockResolvedValueOnce(true) // "Delete AppElent account"
			.mockResolvedValueOnce(false); // "Sign in again to delete"
		await deleteWhole();
		nothingDeleted();
		expect(mockConfirm).toHaveBeenCalledTimes(2);
		expect(mockSignOut).not.toHaveBeenCalled();
	});

	it("a check that fails deletes nothing and says so", async () => {
		mockReload.mockRejectedValueOnce(new Error("offline"));
		await deleteWhole();
		nothingDeleted();
		expect(mockToastError).toHaveBeenCalledWith(
			expect.stringMatching(
				/couldn't check your sign-in\. nothing was deleted/i,
			),
		);
		expect(mockSignOut).not.toHaveBeenCalled();
	});

	it("deletes nobody once another account is signed in", async () => {
		mockDeleteMyData.mockImplementationOnce(async () => {
			mockLiveUserId = "user_other";
			return { done: true };
		});
		await deleteWhole();
		expect(mockDeleteUser).not.toHaveBeenCalled();
		expect(mockToastError).toHaveBeenCalledWith(
			expect.stringMatching(/another account is signed in now/i),
		);
	});

	it("a retry after the data went says the data is already deleted", async () => {
		// The data goes, then Clerk won't delete the login.
		mockDeleteUser.mockRejectedValueOnce(new Error("offline"));
		await deleteWhole();
		expect(mockToastError).toHaveBeenCalledWith(
			expect.stringMatching(/your appelent login isn't/i),
		);

		// Back later: the sign-in is too old.
		mockCheckAuthorization.mockReturnValue(false);
		mockConfirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		await fireEvent.press(
			screen.getByRole("button", { name: /delete my whole appelent account/i }),
		);
		expect(mockConfirm).toHaveBeenLastCalledWith(
			expect.objectContaining({
				title: "Sign in again to finish",
				message: expect.stringMatching(/already deleted/i),
			}),
		);
		expect(mockDeleteMyData).toHaveBeenCalledTimes(1);
	});

	it("Fairway data only: an old sign-in deletes nothing", async () => {
		mockCheckAuthorization.mockReturnValue(false);
		mockConfirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		await render(
			<AppearanceProvider>
				<LocaleProvider>
					<DeleteAccountScreen />
				</LocaleProvider>
			</AppearanceProvider>,
		);
		await fireEvent.press(
			screen.getByRole("button", { name: /delete fairway data only/i }),
		);
		nothingDeleted();
		expect(mockSignOut).not.toHaveBeenCalled();
		expect(mockConfirm).toHaveBeenLastCalledWith(
			expect.objectContaining({ title: "Sign in again to delete" }),
		);
	});
});
