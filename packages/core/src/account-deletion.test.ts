import { describe, expect, it, vi } from "vitest";
import {
	AccountChangedError,
	deleteInBatches,
	hasRecentSignIn,
	isAccountChanged,
	RELOAD_BUDGET_MS,
	StaleSessionError,
} from "./account-deletion";

describe("deleteInBatches", () => {
	it("repeats the batch until the server says done", async () => {
		const batch = vi
			.fn<() => Promise<{ done: boolean }>>()
			.mockResolvedValueOnce({ done: false })
			.mockResolvedValueOnce({ done: false })
			.mockResolvedValueOnce({ done: true });
		await deleteInBatches(batch);
		expect(batch).toHaveBeenCalledTimes(3);
	});

	it("stops at the first failure", async () => {
		const batch = vi
			.fn<() => Promise<{ done: boolean }>>()
			.mockResolvedValueOnce({ done: false })
			.mockRejectedValueOnce(new Error("offline"));
		await expect(deleteInBatches(batch)).rejects.toThrow("offline");
		expect(batch).toHaveBeenCalledTimes(2);
	});

	it("gives up instead of looping forever", async () => {
		const batch = vi.fn(async () => ({ done: false }));
		await expect(deleteInBatches(batch, 3)).rejects.toThrow("did not finish");
		expect(batch).toHaveBeenCalledTimes(3);
	});
});

describe("hasRecentSignIn", () => {
	const account = { userId: "user_1", sessionId: "sess_1" };
	function clerk(recent: boolean) {
		const live = {
			user: { id: "user_1" } as { id: string } | null,
			session: {
				id: "sess_1",
				factorVerificationAge: [1, -1] as readonly number[] | null,
				reload: vi.fn(async () => {}),
				checkAuthorization: vi.fn(() => recent),
			},
		};
		// A server answer brings a new array, as Clerk's `fromJSON` does.
		live.session.reload.mockImplementation(async () => {
			live.session.factorVerificationAge = [0, -1];
		});
		return live;
	}

	it("reloads the session, then asks Clerk for a sign-in within 5 minutes", async () => {
		const live = clerk(true);
		await expect(hasRecentSignIn(live, account)).resolves.toBe(true);
		expect(live.session.reload).toHaveBeenCalledTimes(1);
		expect(live.session.checkAuthorization).toHaveBeenCalledWith({
			reverification: { level: "second_factor", afterMinutes: 5 },
		});
		expect(live.session.reload.mock.invocationCallOrder[0]).toBeLessThan(
			live.session.checkAuthorization.mock.invocationCallOrder[0],
		);
	});

	it("says an old sign-in is too old", async () => {
		await expect(hasRecentSignIn(clerk(false), account)).resolves.toBe(false);
	});

	it("refuses once another account is signed in", async () => {
		const live = clerk(true);
		live.user = { id: "user_2" };
		await expect(hasRecentSignIn(live, account)).rejects.toBeInstanceOf(
			AccountChangedError,
		);
		expect(live.session.reload).not.toHaveBeenCalled();
	});

	it("refuses when the account changes while the session reloads", async () => {
		const live = clerk(true);
		live.session.reload.mockImplementation(async () => {
			live.user = null;
		});
		await expect(hasRecentSignIn(live, account)).rejects.toBeInstanceOf(
			AccountChangedError,
		);
		expect(live.session.checkAuthorization).not.toHaveBeenCalled();
	});

	it("fails when Clerk can't reload the session", async () => {
		const live = clerk(true);
		live.session.reload.mockRejectedValue(new Error("offline"));
		await expect(hasRecentSignIn(live, account)).rejects.toThrow("offline");
	});

	it("refuses a reload Clerk answered from its own copy", async () => {
		const live = clerk(true);
		// Offline or an "invalid" browser: Clerk resolves with what it had.
		live.session.reload.mockImplementation(async () => {});
		await expect(hasRecentSignIn(live, account)).rejects.toBeInstanceOf(
			StaleSessionError,
		);
		expect(live.session.checkAuthorization).not.toHaveBeenCalled();
	});

	it("reads the reloaded session, not one Clerk swapped in meanwhile", async () => {
		const live = clerk(true);
		const reloaded = live.session;
		// A focus touch puts a fresh object for the same session in place while
		// the reload falls back to its cached copy.
		reloaded.reload.mockImplementation(async () => {
			live.session = {
				...reloaded,
				factorVerificationAge: [0, -1],
				checkAuthorization: vi.fn(() => true),
			};
		});
		await expect(hasRecentSignIn(live, account)).rejects.toBeInstanceOf(
			StaleSessionError,
		);
	});

	it("refuses a reload that took too long, even after a touch answered", async () => {
		const live = clerk(true);
		const start = Date.now();
		const now = vi.spyOn(Date, "now").mockReturnValue(start);
		// A touch replaced the age, then the reload hung offline while asleep.
		live.session.reload.mockImplementation(async () => {
			live.session.factorVerificationAge = [4, -1];
			now.mockReturnValue(start + RELOAD_BUDGET_MS + 1);
		});
		await expect(hasRecentSignIn(live, account)).rejects.toBeInstanceOf(
			StaleSessionError,
		);
		expect(live.session.checkAuthorization).not.toHaveBeenCalled();
		now.mockRestore();
	});

	it("lets a session without a sign-in age through to Clerk's own check", async () => {
		const live = clerk(false);
		live.session.factorVerificationAge = null;
		live.session.reload.mockImplementation(async () => {});
		await expect(hasRecentSignIn(live, account)).resolves.toBe(false);
	});
});

describe("isAccountChanged", () => {
	it("spots Clerk's and Convex's account switch, nothing else", () => {
		expect(isAccountChanged(new AccountChangedError())).toBe(true);
		expect(isAccountChanged({ data: { code: "accountChanged" } })).toBe(true);
		expect(isAccountChanged(new Error("offline"))).toBe(false);
		expect(isAccountChanged(null)).toBe(false);
	});
});
