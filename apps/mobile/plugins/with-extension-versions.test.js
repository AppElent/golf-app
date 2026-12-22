/**
 * The fixture is this app's Xcode project as `expo prebuild -p ios` writes it
 * without this plugin: the app, the expo-widgets extension, the watch app and
 * its complications. To refresh it, prebuild with the plugin taken out of
 * `app.json` and copy `ios/FairwayDev.xcodeproj/project.pbxproj`.
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { IOSConfig } = require("expo/config-plugins");
const withExtensionVersions = require("./with-extension-versions");

const { addVersionSyncPhases, PHASE_NAME } = withExtensionVersions;
const APP = "FairwayDev";
const SYNCED = ["ExpoWidgetsTarget", "watch", "watchwidget"];

let root;

beforeEach(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "extension-versions-"));
	const xcodeproj = path.join(root, "ios", `${APP}.xcodeproj`);
	fs.mkdirSync(xcodeproj, { recursive: true });
	fs.copyFileSync(
		path.join(__dirname, "__fixtures__", "project.pbxproj"),
		path.join(xcodeproj, "project.pbxproj"),
	);
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const readProject = () => IOSConfig.XcodeUtils.getPbxproj(root);

/** Runs the plugin's mod on the project on disk, as prebuild does. */
async function runMod() {
	const config = withExtensionVersions({ name: "Fairway", slug: "fairway" });
	await config.mods.ios.finalized({
		...config,
		modRequest: { projectRoot: root },
		modResults: {},
	});
}

function targetNamed(project, name) {
	const target = Object.values(project.pbxNativeTargetSection()).find(
		(entry) => typeof entry === "object" && entry.name === name,
	);
	if (!target) throw new Error(`No target ${name} in the fixture`);
	return target;
}

const configurationsOf = (project, name) =>
	IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
		project,
		targetNamed(project, name).buildConfigurationList,
	).map(([, configuration]) => configuration);

const syncPhasesOf = (project, name) =>
	targetNamed(project, name).buildPhases.filter(
		({ comment }) => comment === PHASE_NAME,
	);

function setSdk(project, name, sdk) {
	for (const configuration of configurationsOf(project, name)) {
		configuration.buildSettings.SDKROOT = sdk;
	}
}

describe("with-extension-versions", () => {
	it("adds the phase to the widgets extension, the watch app and its complications, not to the app", async () => {
		await runMod();
		const project = readProject();
		for (const name of SYNCED) {
			expect(syncPhasesOf(project, name)).toHaveLength(1);
		}
		expect(syncPhasesOf(project, APP)).toHaveLength(0);
	});

	it("turns script sandboxing off in every configuration of those targets only", async () => {
		const sandboxing = (name) =>
			configurationsOf(readProject(), name).map(
				({ buildSettings }) => buildSettings.ENABLE_USER_SCRIPT_SANDBOXING,
			);
		const appBefore = sandboxing(APP);
		await runMod();
		for (const name of SYNCED) {
			expect(sandboxing(name)).toEqual(["NO", "NO"]);
		}
		expect(sandboxing(APP)).toEqual(appBefore);
		expect(appBefore).not.toContain("NO");
	});

	it("changes nothing when the mod runs again on its own output", async () => {
		await runMod();
		const { filepath } = readProject();
		const once = fs.readFileSync(filepath, "utf8");
		await runMod();
		expect(fs.readFileSync(filepath, "utf8")).toBe(once);
	});

	it("tells the watch app from the iPhone app by its watchos SDK", () => {
		const project = readProject();
		// Same product type as the app and no telling name: only the SDK is left.
		targetNamed(project, "watch").name = "Companion";
		expect(addVersionSyncPhases(project)).toContain("Companion");
	});

	it("finds extensions by their product type, not their name", () => {
		const project = readProject();
		targetNamed(project, "ExpoWidgetsTarget").name = "Renamed";
		targetNamed(project, "watchwidget").productType =
			'"com.apple.product-type.bundle.unit-test"';
		expect(addVersionSyncPhases(project).sort()).toEqual(["Renamed", "watch"]);
	});

	it("throws when no application target is an iOS app", () => {
		const project = readProject();
		setSdk(project, APP, "watchos");
		expect(() => addVersionSyncPhases(project)).toThrow(
			"expected one iOS application target, found 0",
		);
	});

	it("throws when two application targets are iOS apps", () => {
		const project = readProject();
		setSdk(project, "watch", "iphoneos");
		expect(() => addVersionSyncPhases(project)).toThrow(
			"expected one iOS application target, found 2",
		);
	});
});

describe("the phase's script", () => {
	/**
	 * PlistBuddy exists only on macOS and CI runs Jest on Linux, so this stands
	 * in for its three commands, over files of `key=value` lines.
	 */
	const PLIST_BUDDY = `#!/bin/sh
FILE=$3
set -f
set -- $2
COMMAND=$1 KEY=\${2#:}
shift 2
[ "$COMMAND" = Add ] && shift
VALUE=$*
case "$COMMAND" in
  Print) grep -q "^$KEY=" "$FILE" && sed -n "s/^$KEY=//p" "$FILE" ;;
  Set) grep -q "^$KEY=" "$FILE" && sed "s/^$KEY=.*/$KEY=$VALUE/" "$FILE" > "$FILE.new" && mv "$FILE.new" "$FILE" ;;
  Add) echo "$KEY=$VALUE" >> "$FILE" ;;
esac
`;

	/** The script as Xcode reads it back from the written project. */
	async function writtenScript() {
		await runMod();
		const project = readProject();
		const [{ value }] = syncPhasesOf(project, "watch");
		const phase = project.hash.project.objects.PBXShellScriptBuildPhase[value];
		return JSON.parse(phase.shellScript);
	}

	async function sync(app, extension) {
		const buddy = path.join(root, "PlistBuddy");
		fs.writeFileSync(buddy, PLIST_BUDDY, { mode: 0o755 });
		const script = await writtenScript();
		expect(script).toContain("/usr/libexec/PlistBuddy");
		const srcRoot = path.join(root, "ios");
		fs.mkdirSync(path.join(srcRoot, APP));
		fs.writeFileSync(path.join(srcRoot, APP, "Info.plist"), app);
		const built = path.join(root, "Info.plist");
		fs.writeFileSync(built, extension);
		execFileSync(
			"/bin/sh",
			["-c", script.replace("/usr/libexec/PlistBuddy", buddy)],
			{
				env: {
					PATH: process.env.PATH,
					SRCROOT: srcRoot,
					TARGET_BUILD_DIR: root,
					INFOPLIST_PATH: "Info.plist",
					PRODUCT_NAME: "watch",
				},
			},
		);
		return fs.readFileSync(built, "utf8");
	}

	it("copies the app's build number and version, adding a missing key", async () => {
		expect(
			await sync(
				"CFBundleVersion=42\nCFBundleShortVersionString=1.2.0\n",
				"CFBundleVersion=1\n",
			),
		).toBe("CFBundleVersion=42\nCFBundleShortVersionString=1.2.0\n");
	});

	it("skips a value that is still a build setting and copies the other", async () => {
		expect(
			await sync(
				"CFBundleVersion=$(CURRENT_PROJECT_VERSION)\nCFBundleShortVersionString=1.2.0\n",
				"CFBundleVersion=1\nCFBundleShortVersionString=1.0\n",
			),
		).toBe("CFBundleVersion=1\nCFBundleShortVersionString=1.2.0\n");
	});

	it("skips a key the app's plist does not have", async () => {
		expect(
			await sync("CFBundleVersion=42\n", "CFBundleShortVersionString=1.0\n"),
		).toBe("CFBundleShortVersionString=1.0\nCFBundleVersion=42\n");
	});
});
