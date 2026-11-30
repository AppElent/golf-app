import { AccountChangedError } from "@fairway/core/account-deletion";
import {
	type DeletionSteps,
	runAccountDeletion,
} from "./account-deletion-model";

function steps(overrides: Partial<DeletionSteps> = {}) {
	const calls: string[] = [];
	const batches = [false, true];
	const all: DeletionSteps = {
		hasRecentSignIn: jest.fn(async () => {
			calls.push("check");
			return true;
		}),
		deleteBatch: jest.fn(async () => {
			calls.push("batch");
			return { done: batches.shift() ?? true };
		}),
		clearLocalCopy: jest.fn(() => {
			calls.push("clear");
		}),
		signOut: jest.fn(async () => {
			calls.push("signOut");
		}),
		deleteLogin: jest.fn(async () => {
			calls.push("deleteLogin");
		}),
		...overrides,
	};
	return { all, calls };
}

describe("runAccountDeletion", () => {
	it("Fairway data only: purges in batches, clears the phone's copy, signs out, keeps the login", async () => {
		const { all, calls } = steps();
		await expect(runAccountDeletion("app", all)).resolves.toBe("done");
		expect(calls).toEqual(["check", "batch", "batch", "clear", "signOut"]);
		expect(all.deleteLogin).not.toHaveBeenCalled();
	});

	it("whole account: purges, clears the phone's copy, then deletes the login", async () => {
		const { all, calls } = steps();
		await expect(runAccountDeletion("account", all)).resolves.toBe("done");
		expect(calls).toEqual(["check", "batch", "batch", "clear", "deleteLogin"]);
		expect(all.signOut).not.toHaveBeenCalled();
	});

	it.each(["app", "account"] as const)(
		"%s: a failed purge stops before the phone or the login is touched",
		async (choice) => {
			const { all, calls } = steps({
				deleteBatch: jest.fn(async () => {
					throw new Error("offline");
				}),
			});
			await expect(runAccountDeletion(choice, all)).resolves.toBe("data");
			expect(calls).toEqual(["check"]);
		},
	);

	it("whole account: reports a login Clerk would not delete", async () => {
		const { all } = steps({
			deleteLogin: jest.fn(async () => {
				throw new Error("offline");
			}),
		});
		await expect(runAccountDeletion("account", all)).resolves.toBe("login");
		expect(all.clearLocalCopy).toHaveBeenCalled();
	});

	it("Fairway data only: reports a sign-out that failed", async () => {
		const { all } = steps({
			signOut: jest.fn(async () => {
				throw new Error("offline");
			}),
		});
		await expect(runAccountDeletion("app", all)).resolves.toBe("sign-out");
		expect(all.deleteLogin).not.toHaveBeenCalled();
	});

	it.each(["app", "account"] as const)(
		"%s: a sign-in that is too old deletes nothing",
		async (choice) => {
			const { all } = steps({ hasRecentSignIn: jest.fn(async () => false) });
			await expect(runAccountDeletion(choice, all)).resolves.toBe("sign-in");
			expect(all.deleteBatch).not.toHaveBeenCalled();
			expect(all.clearLocalCopy).not.toHaveBeenCalled();
			expect(all.signOut).not.toHaveBeenCalled();
			expect(all.deleteLogin).not.toHaveBeenCalled();
		},
	);

	it.each(["app", "account"] as const)(
		"%s: a sign-in check that fails deletes nothing",
		async (choice) => {
			const { all } = steps({
				hasRecentSignIn: jest.fn(async () => {
					throw new Error("offline");
				}),
			});
			await expect(runAccountDeletion(choice, all)).resolves.toBe("check");
			expect(all.deleteBatch).not.toHaveBeenCalled();
			expect(all.clearLocalCopy).not.toHaveBeenCalled();
			expect(all.signOut).not.toHaveBeenCalled();
			expect(all.deleteLogin).not.toHaveBeenCalled();
		},
	);

	it("an account switch at any step says so, so nobody deletes the other account", async () => {
		const switched = () =>
			jest.fn(async () => {
				throw new AccountChangedError();
			});
		for (const step of ["hasRecentSignIn", "deleteLogin"] as const) {
			const { all } = steps({ [step]: switched() });
			await expect(runAccountDeletion("account", all)).resolves.toBe("changed");
		}
		const { all } = steps({
			deleteBatch: jest.fn(async () => {
				throw { data: { code: "accountChanged" } };
			}),
		});
		await expect(runAccountDeletion("account", all)).resolves.toBe("changed");
		expect(all.deleteLogin).not.toHaveBeenCalled();
	});
});
