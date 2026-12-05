// @vitest-environment node
// Runs in the root Vitest suite (`pnpm test`); vitest.config.ts excludes the
// rest of apps/mobile, which is Jest's.
import { describe, expect, it } from "vitest";
import { parseArgs, phoneAppPath, pickSimulator } from "./devbuild-ios.mjs";

const PRODUCTS = "/DerivedData/FairwayDev-abc/Build/Products";

/** One `xcodebuild -showBuildSettings -json` entry. */
function target(name, platform, wrapper) {
	return {
		target: name,
		buildSettings: {
			FULL_PRODUCT_NAME: `${name}.${wrapper}`,
			PLATFORM_NAME: platform,
			TARGET_BUILD_DIR: `${PRODUCTS}/Debug-${platform}`,
			WRAPPER_EXTENSION: wrapper,
		},
	};
}

describe("phoneAppPath", () => {
	it("picks the phone app over the watch app and the watch widget (APP-1297)", () => {
		const entries = [
			target("FairwayDev", "iphonesimulator", "app"),
			target("watch", "watchsimulator", "app"),
			target("watch-widget", "watchsimulator", "appex"),
		];
		expect(phoneAppPath(entries)).toBe(
			`${PRODUCTS}/Debug-iphonesimulator/FairwayDev.app`,
		);
	});

	it("fails when no iOS app target is listed", () => {
		expect(() =>
			phoneAppPath([target("watch", "watchsimulator", "app")]),
		).toThrow(/found 0/);
	});
});

describe("parseArgs", () => {
	it("takes the device and configuration and passes the rest to expo", () => {
		expect(
			parseArgs(["--device", "iPhone 17", "--no-bundler", "--port=8091"]),
		).toEqual({
			device: "iPhone 17",
			port: "8091",
			configuration: "Debug",
			rest: ["--no-bundler", "--port", "8091"],
		});
		expect(
			parseArgs(["-d", "ABC", "--configuration", "Release"]),
		).toMatchObject({
			device: "ABC",
			configuration: "Release",
			rest: [],
		});
	});

	it("refuses --binary, which skips the build", () => {
		expect(() => parseArgs(["--binary", "x.app"])).toThrow(/--binary/);
	});
});

describe("pickSimulator", () => {
	const devices = {
		"com.apple.CoreSimulator.SimRuntime.watchOS-27-0": [
			{ name: "Apple Watch", udid: "W", state: "Booted", isAvailable: true },
		],
		"com.apple.CoreSimulator.SimRuntime.iOS-27-0": [
			{ name: "iPad Pro", udid: "P", state: "Booted", isAvailable: true },
			{
				name: "iPhone 17 Pro",
				udid: "A",
				state: "Shutdown",
				isAvailable: true,
			},
			{ name: "iPhone 17", udid: "B", state: "Booted", isAvailable: true },
			{ name: "iPhone Air", udid: "C", state: "Booted", isAvailable: false },
		],
	};

	it("prefers a booted iPhone, never a watch or iPad", () => {
		expect(pickSimulator(devices, "").udid).toBe("B");
	});

	it("finds a named or UDID simulator", () => {
		expect(pickSimulator(devices, "iPhone 17 Pro").udid).toBe("A");
		expect(pickSimulator(devices, "P").udid).toBe("P");
		expect(() => pickSimulator(devices, "W")).toThrow(
			/no available iOS simulator/,
		);
	});

	it("falls back to the first available iPhone", () => {
		const shutdown = {
			"iOS-27-0": [
				{
					name: "iPhone 17 Pro",
					udid: "A",
					state: "Shutdown",
					isAvailable: true,
				},
			],
		};
		expect(pickSimulator(shutdown, "").udid).toBe("A");
	});
});
