import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	signOut: vi.fn<(options?: { redirectUrl?: string }) => Promise<void>>(),
	deleteUser: vi.fn<() => Promise<void>>(),
	deleteMyData: vi.fn<(args: object) => Promise<{ done: boolean }>>(),
	reload: vi.fn<() => Promise<void>>(),
	checkAuthorization: vi.fn<(params: object) => boolean>(),
	/** What the golfer does in Clerk's verify dialog. */
	dialog: "verify" as "verify" | "cancel" | "fail",
	email: "golfer@example.com" as string | undefined,
	/** Who Clerk has signed in right now; another tab can switch it. */
	liveUserId: "user_golfer",
	/** The session's sign-in age; a reload from the server replaces it. */
	fva: [1, -1] as readonly number[],
	/** Clerk refuses the retried delete too: it hands back its hint. */
	refuseDeleteRetry: false,
}));
vi.mock("@clerk/react", async () => {
	const { ClerkRuntimeError } = await import("@clerk/react/errors");
	const isHint = (value: unknown) =>
		typeof value === "object" && value !== null && "clerk_error" in value;
	const liveSession = {
		id: "sess_1",
		get factorVerificationAge() {
			return mocks.fva;
		},
		reload: () => mocks.reload(),
		checkAuthorization: (params: object) => mocks.checkAuthorization(params),
	};
	const liveClerk = {
		signOut: (...args: [{ redirectUrl?: string }?]) => mocks.signOut(...args),
		get user() {
			return mocks.email
				? { id: mocks.liveUserId, delete: mocks.deleteUser }
				: null;
		},
		get session() {
			return mocks.email ? liveSession : null;
		},
	};
	return {
		// One live client, as Clerk's: its user and session change under it.
		useClerk: () => liveClerk,
		useUser: () => ({
			user: mocks.email
				? {
						id: "user_golfer",
						primaryEmailAddress: { emailAddress: mocks.email },
						delete: mocks.deleteUser,
					}
				: null,
		}),
		// Clerk's verify dialog, as `mocks.dialog` says: a hint opens it, then
		// the call runs again (verified) or throws (cancelled).
		useReverification:
			<A extends unknown[], R>(fetcher: (...a: A) => Promise<R>) =>
			async (...args: A) => {
				const first = await fetcher(...args);
				if (!isHint(first)) return first;
				if (mocks.refuseDeleteRetry) return first;
				if (mocks.dialog === "cancel") {
					throw new ClerkRuntimeError("The user cancelled.", {
						code: "reverification_cancelled",
					});
				}
				if (mocks.dialog === "verify") {
					mocks.checkAuthorization.mockReturnValue(true);
				}
				return fetcher(...args);
			},
	};
});
vi.mock("convex/react", () => ({
	useMutation: () => mocks.deleteMyData,
}));

import { AccountSection } from "./account-section";

beforeEach(() => {
	vi.clearAllMocks();
	mocks.email = "golfer@example.com";
	mocks.signOut.mockResolvedValue(undefined);
	mocks.deleteMyData.mockResolvedValue({ done: true });
	window.sessionStorage.clear();
	mocks.deleteUser.mockResolvedValue(undefined);
	mocks.reload.mockImplementation(async () => {
		mocks.fva = [0, -1];
	});
	mocks.checkAuthorization.mockReturnValue(true);
	mocks.dialog = "verify";
	mocks.liveUserId = "user_golfer";
	mocks.refuseDeleteRetry = false;
});
afterEach(cleanup);

const signOutButton = () =>
	screen.getByRole("button", { name: /sign(ing)? out/i });

it("shows who is signed in", () => {
	render(<AccountSection />);
	expect(screen.getByText("golfer@example.com")).toBeTruthy();
	expect(screen.getByRole("heading", { name: "Account" })).toBeTruthy();
});

it("signs out through Clerk once", async () => {
	let finish = () => {};
	mocks.signOut.mockReturnValue(
		new Promise<void>((resolve) => {
			finish = resolve;
		}),
	);
	render(<AccountSection />);
	fireEvent.click(signOutButton());
	expect(mocks.signOut).toHaveBeenCalledTimes(1);
	// While Clerk works, the button cannot send a second request.
	expect(signOutButton().textContent).toBe("Signing out…");
	expect((signOutButton() as HTMLButtonElement).disabled).toBe(true);
	fireEvent.click(signOutButton());
	expect(mocks.signOut).toHaveBeenCalledTimes(1);
	await act(async () => finish());
});

it("says so and allows a retry when sign-out fails", async () => {
	mocks.signOut.mockRejectedValueOnce(new Error("offline"));
	render(<AccountSection />);
	fireEvent.click(signOutButton());
	expect((await screen.findByRole("alert")).textContent).toMatch(
		/couldn't sign out/i,
	);
	expect((signOutButton() as HTMLButtonElement).disabled).toBe(false);
	await act(async () => fireEvent.click(signOutButton()));
	expect(mocks.signOut).toHaveBeenCalledTimes(2);
});

it("links to the AppElent account portal in a new tab", () => {
	render(<AccountSection />);
	const link = screen.getByRole("link", {
		name: /^manage your appelent account/i,
	});
	expect(link.getAttribute("href")).toBe("https://account.appelent.nl");
	expect(link.getAttribute("target")).toBe("_blank");
	expect(link.getAttribute("rel")).toBe("noopener noreferrer");
	// Screen readers hear that it leaves the page.
	expect(link.textContent).toMatch(/opens in a new tab/);
	// Fairway's own account actions stay.
	expect(signOutButton()).toBeTruthy();
	expect(screen.getByRole("button", { name: "Delete account…" })).toBeTruthy();
});

it("still offers sign-out before Clerk has loaded the user", () => {
	mocks.email = undefined;
	render(<AccountSection />);
	expect(screen.queryByText(/signed in as/i)).toBeNull();
	expect(signOutButton()).toBeTruthy();
});

describe("account deletion", () => {
	const open = () =>
		fireEvent.click(screen.getByRole("button", { name: "Delete account…" }));
	const choose = (name: RegExp) =>
		fireEvent.click(screen.getByRole("button", { name }));
	const APP = /^delete fairway data only/i;
	const ACCOUNT = /^delete my whole appelent account/i;
	const confirmButton = () =>
		screen.getByRole("button", {
			name: /^(delete fairway data|delete appelent account|deleting…|checking your sign-in…)$/i,
		});

	it("offers Fairway data first, then the whole account, naming the other apps", () => {
		render(<AccountSection />);
		open();
		const panel = screen.getByRole("region", {
			name: "What do you want to delete?",
		});
		const options = [...panel.querySelectorAll("button")].map(
			(b) => b.textContent ?? "",
		);
		expect(options[0]).toMatch(APP);
		expect(options[1]).toMatch(ACCOUNT);
		expect(options[1]).toMatch(/gather, foundry,\s+fairway and arcade club/i);
		// The safe choice has focus.
		expect(document.activeElement?.textContent).toBe("Cancel");
	});

	it("cancelling at either step deletes nothing", () => {
		render(<AccountSection />);
		open();
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("region")).toBeNull();
		expect(document.activeElement?.textContent).toBe("Delete account…");
		open();
		choose(ACCOUNT);
		expect(
			screen.getByRole("region", {
				name: "Delete your whole AppElent account?",
			}).textContent,
		).toMatch(/can't be undone/i);
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

		expect(mocks.deleteMyData).not.toHaveBeenCalled();
		expect(mocks.deleteUser).not.toHaveBeenCalled();
		expect(mocks.signOut).not.toHaveBeenCalled();
	});

	describe("Fairway data only", () => {
		it("deletes the data in batches, then signs out and keeps the Clerk user", async () => {
			mocks.deleteMyData
				.mockResolvedValueOnce({ done: false })
				.mockResolvedValueOnce({ done: true });
			render(<AccountSection />);
			open();
			choose(APP);
			expect(
				screen.getByRole("region", { name: "Delete your Fairway data?" })
					.textContent,
			).toMatch(/keeps working in gather, foundry and arcade club/i);
			await act(async () => fireEvent.click(confirmButton()));

			expect(mocks.deleteMyData).toHaveBeenCalledTimes(2);
			expect(mocks.deleteMyData).toHaveBeenCalledWith({
				expectedSubject: "user_golfer",
			});
			expect(mocks.signOut).toHaveBeenCalledTimes(1);
			// The public `/` has no sign-in card to show the notice on.
			expect(mocks.signOut).toHaveBeenCalledWith({ redirectUrl: "/profile" });
			expect(mocks.deleteMyData.mock.invocationCallOrder[1]).toBeLessThan(
				mocks.signOut.mock.invocationCallOrder[0],
			);
			// The login is shared with the other AppElent apps.
			expect(mocks.deleteUser).not.toHaveBeenCalled();
			// The sign-in card confirms it once.
			expect(window.sessionStorage.getItem("fairway.dataDeleted")).toBe("1");
		});

		it("stays signed in and offers a retry when the data cannot go", async () => {
			mocks.deleteMyData.mockRejectedValueOnce(new Error("offline"));
			render(<AccountSection />);
			open();
			choose(APP);
			await act(async () => fireEvent.click(confirmButton()));

			expect(screen.getByRole("alert").textContent).toMatch(
				/login wasn't touched/i,
			);
			expect(mocks.signOut).not.toHaveBeenCalled();
			expect(mocks.deleteUser).not.toHaveBeenCalled();
			await act(async () => fireEvent.click(confirmButton()));
			expect(mocks.signOut).toHaveBeenCalledTimes(1);
			expect(mocks.deleteUser).not.toHaveBeenCalled();
		});
	});

	describe("whole AppElent account", () => {
		it("deletes the app data, then the Clerk user", async () => {
			let finish = () => {};
			mocks.deleteUser.mockImplementation(() => {
				return new Promise<void>((resolve) => {
					finish = resolve;
				});
			});
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			expect(mocks.deleteMyData).toHaveBeenCalledWith({
				expectedSubject: "user_golfer",
			});
			expect(mocks.deleteUser).toHaveBeenCalledTimes(1);
			expect(mocks.deleteMyData.mock.invocationCallOrder[0]).toBeLessThan(
				mocks.deleteUser.mock.invocationCallOrder[0],
			);
			expect(mocks.signOut).not.toHaveBeenCalled();
			// Nothing can start a second run, or sign out halfway.
			expect(confirmButton().textContent).toBe("Deleting…");
			expect((confirmButton() as HTMLButtonElement).disabled).toBe(true);
			expect((signOutButton() as HTMLButtonElement).disabled).toBe(true);
			await act(async () => finish());
			expect(screen.queryByRole("alert")).toBeNull();
			expect(window.sessionStorage.getItem("fairway.dataDeleted")).toBeNull();
		});

		it("keeps the golfer signed in when the data cannot go", async () => {
			mocks.deleteMyData.mockRejectedValueOnce(new Error("offline"));
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			expect(screen.getByRole("alert").textContent).toMatch(
				/couldn't finish deleting/i,
			);
			expect(mocks.deleteUser).not.toHaveBeenCalled();
			expect(mocks.signOut).not.toHaveBeenCalled();
			expect((confirmButton() as HTMLButtonElement).disabled).toBe(false);
			await act(async () => fireEvent.click(confirmButton()));
			expect(mocks.deleteUser).toHaveBeenCalledTimes(1);
		});

		it("says the login is left when Clerk refuses, and a retry finishes it", async () => {
			mocks.deleteUser.mockRejectedValueOnce(new Error("offline"));
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			expect(screen.getByRole("alert").textContent).toMatch(
				/your appelent login wasn't/i,
			);
			expect(mocks.signOut).not.toHaveBeenCalled();
			await act(async () => fireEvent.click(confirmButton()));
			expect(mocks.deleteMyData).toHaveBeenCalledTimes(2);
			expect(mocks.deleteUser).toHaveBeenCalledTimes(2);
			expect(screen.queryByRole("alert")).toBeNull();
		});
	});
	describe("recent sign-in", () => {
		const nothingDeleted = () => {
			expect(mocks.deleteMyData).not.toHaveBeenCalled();
			expect(mocks.deleteUser).not.toHaveBeenCalled();
			expect(mocks.signOut).not.toHaveBeenCalled();
		};

		it.each([
			["app", APP],
			["account", ACCOUNT],
		] as const)(
			"%s: checks a 5-minute sign-in on a fresh session before deleting",
			async (_, choice) => {
				render(<AccountSection />);
				open();
				choose(choice);
				await act(async () => fireEvent.click(confirmButton()));

				expect(mocks.checkAuthorization).toHaveBeenCalledWith({
					reverification: { level: "second_factor", afterMinutes: 5 },
				});
				expect(mocks.reload.mock.invocationCallOrder[0]).toBeLessThan(
					mocks.checkAuthorization.mock.invocationCallOrder[0],
				);
				expect(
					mocks.checkAuthorization.mock.invocationCallOrder[0],
				).toBeLessThan(mocks.deleteMyData.mock.invocationCallOrder[0]);
			},
		);

		it("an old sign-in confirmed in Clerk's dialog deletes, the Clerk user last", async () => {
			mocks.checkAuthorization.mockReturnValue(false);
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			expect(mocks.checkAuthorization).toHaveBeenCalledTimes(2);
			expect(mocks.deleteMyData).toHaveBeenCalledTimes(1);
			expect(mocks.deleteUser).toHaveBeenCalledTimes(1);
			expect(mocks.deleteMyData.mock.invocationCallOrder[0]).toBeLessThan(
				mocks.deleteUser.mock.invocationCallOrder[0],
			);
			expect(screen.queryByRole("alert")).toBeNull();
		});

		it.each([
			["app", APP],
			["account", ACCOUNT],
		] as const)(
			"%s: closing Clerk's dialog deletes nothing and says so",
			async (_, choice) => {
				mocks.checkAuthorization.mockReturnValue(false);
				mocks.dialog = "cancel";
				render(<AccountSection />);
				open();
				choose(choice);
				await act(async () => fireEvent.click(confirmButton()));

				nothingDeleted();
				expect(screen.getByRole("alert").textContent).toMatch(
					/^nothing was deleted\. confirm it's you/i,
				);
				// The golfer can try again from the same panel.
				expect((confirmButton() as HTMLButtonElement).disabled).toBe(false);
			},
		);

		it("a sign-in Clerk still finds too old deletes nothing and says to sign in again", async () => {
			mocks.checkAuthorization.mockReturnValue(false);
			mocks.dialog = "fail";
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			nothingDeleted();
			expect(screen.getByRole("alert").textContent).toMatch(
				/nothing was deleted.*sign in again/i,
			);
		});

		it("a check that fails deletes nothing and says so", async () => {
			mocks.reload.mockRejectedValueOnce(new Error("offline"));
			render(<AccountSection />);
			open();
			choose(APP);
			await act(async () => fireEvent.click(confirmButton()));

			nothingDeleted();
			expect(screen.getByRole("alert").textContent).toMatch(
				/couldn't check your sign-in\. nothing was deleted/i,
			);
			await act(async () => fireEvent.click(confirmButton()));
			expect(mocks.deleteMyData).toHaveBeenCalledTimes(1);
		});

		it("an account switch during the check deletes nothing and says so", async () => {
			mocks.reload.mockImplementationOnce(async () => {
				mocks.liveUserId = "user_other";
			});
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			nothingDeleted();
			expect(screen.getByRole("alert").textContent).toMatch(
				/another account is signed in now/i,
			);
		});

		it("shows it is checking, not deleting, while Clerk's dialog is open", async () => {
			let answer = () => {};
			mocks.reload.mockImplementationOnce(
				() =>
					new Promise<void>((resolve) => {
						answer = () => {
							mocks.fva = [0, -1];
							resolve();
						};
					}),
			);
			render(<AccountSection />);
			open();
			choose(APP);
			await act(async () => fireEvent.click(confirmButton()));
			expect(confirmButton().textContent).toBe("Checking your sign-in…");
			await act(async () => answer());
		});

		it("a retry after the data went says deleting already started", async () => {
			// The data goes, then Clerk won't delete the login.
			mocks.deleteUser.mockRejectedValueOnce(new Error("offline"));
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));
			expect(screen.getByRole("alert").textContent).toMatch(
				/fairway data was deleted/i,
			);

			// Back later: the sign-in is too old, and the golfer closes the dialog.
			mocks.checkAuthorization.mockReturnValue(false);
			mocks.dialog = "cancel";
			await act(async () => fireEvent.click(confirmButton()));
			const alert = screen.getByRole("alert").textContent ?? "";
			expect(alert).toMatch(/deleting your fairway data already started/i);
			expect(alert).not.toMatch(/^nothing was deleted|keep everything/i);
			expect(mocks.deleteMyData).toHaveBeenCalledTimes(1);
		});
	});
	describe("deleting the Clerk user", () => {
		it("deletes nobody once another account is signed in, and doesn't advise deleting again", async () => {
			mocks.deleteMyData.mockImplementation(async () => {
				// Another tab signs in to another account while the data goes.
				mocks.liveUserId = "user_other";
				return { done: true };
			});
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			expect(mocks.deleteUser).not.toHaveBeenCalled();
			const alert = screen.getByRole("alert").textContent ?? "";
			expect(alert).toMatch(/another account is signed in now/i);
			expect(alert).not.toMatch(/try again/i);
			// No button left that would delete the other account.
			expect(screen.queryByRole("region")).toBeNull();
		});

		it("Fairway data only: doesn't sign out another account that signed in during the last batch", async () => {
			mocks.deleteMyData.mockImplementation(async () => {
				mocks.liveUserId = "user_other";
				return { done: true };
			});
			render(<AccountSection />);
			open();
			choose(APP);
			await act(async () => fireEvent.click(confirmButton()));

			expect(mocks.signOut).not.toHaveBeenCalled();
			expect(screen.getByRole("alert").textContent).toMatch(
				/another account is signed in now/i,
			);
		});

		it("a retry after part of the data went also says deleting already started", async () => {
			mocks.deleteMyData
				.mockResolvedValueOnce({ done: false })
				.mockRejectedValueOnce(new Error("offline"));
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			mocks.checkAuthorization.mockReturnValue(false);
			mocks.dialog = "cancel";
			await act(async () => fireEvent.click(confirmButton()));
			expect(screen.getByRole("alert").textContent).toMatch(
				/deleting your fairway data already started/i,
			);
		});

		it("says the login is left when the golfer closes Clerk's dialog at the last step", async () => {
			// The window lapsed while the data went: Clerk asks again for the login.
			mocks.dialog = "cancel";
			mocks.deleteUser.mockResolvedValueOnce(
				// biome-ignore lint/suspicious/noExplicitAny: Clerk's hint, as the API sends it.
				{ clerk_error: { reason: "reverification-error" } } as any,
			);
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			expect(mocks.deleteMyData).toHaveBeenCalledTimes(1);
			expect(screen.getByRole("alert").textContent).toMatch(
				/fairway data was deleted, but your appelent login wasn't\. try again/i,
			);
			expect((confirmButton() as HTMLButtonElement).disabled).toBe(false);
		});

		it("says the login is left when Clerk refuses the retried delete too", async () => {
			mocks.refuseDeleteRetry = true;
			mocks.deleteUser.mockResolvedValueOnce(
				// biome-ignore lint/suspicious/noExplicitAny: Clerk's hint, as the API sends it.
				{ clerk_error: { reason: "reverification-error" } } as any,
			);
			render(<AccountSection />);
			open();
			choose(ACCOUNT);
			await act(async () => fireEvent.click(confirmButton()));

			expect(screen.getByRole("alert").textContent).toMatch(
				/your appelent login wasn't/i,
			);
			// Not stuck on "Deleting…".
			expect((confirmButton() as HTMLButtonElement).disabled).toBe(false);
		});
	});
});
