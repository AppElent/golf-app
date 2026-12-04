/**
 * One identity per EAS profile, so production, preview and development builds
 * install side by side. `app.json` holds everything shared; this file only
 * swaps the per-variant name, scheme, bundle ID, package and icon (a DEV, TEST
 * or PREVIEW badge; see `assets/images/README.md`).
 *
 * `APP_VARIANT` is set per profile in `eas.json`. Unset means a local
 * development build, so a local run never replaces a store install.
 */
import type { ConfigContext, ExpoConfig } from "expo/config";

/** The Apple Developer team (docs/runbooks/mobile.md). `@bacons/apple-targets`
 * signs the watch app and its complications with it; without it the plugin
 * warns and those targets have no team (APP-1106). */
const APPLE_TEAM_ID = "D8AMB5N29A";

type AppVariant = "development" | "test" | "preview" | "production";

const VARIANTS = {
	production: { suffix: "", name: "Fairway", scheme: "fairway", icon: "" },
	preview: {
		suffix: ".preview",
		name: "Fairway Preview",
		scheme: "fairway-preview",
		icon: "-preview",
	},
	// Bundled JS on the development backend (Convex dev, Clerk test instance),
	// for trying unmerged backend changes away from the Mac.
	test: {
		suffix: ".test",
		name: "Fairway Test",
		scheme: "fairway-test",
		icon: "-test",
	},
	development: {
		suffix: ".dev",
		name: "Fairway Dev",
		scheme: "fairway-dev",
		icon: "-dev",
	},
} as const satisfies Record<AppVariant, object>;

function appVariant(): AppVariant {
	const value = process.env.APP_VARIANT;
	if (!value) return "development";
	if (value in VARIANTS) return value as AppVariant;
	throw new Error(`Unknown APP_VARIANT "${value}"`);
}

export default ({ config }: ConfigContext): ExpoConfig => {
	const variant = appVariant();
	const { suffix, name, scheme, icon } = VARIANTS[variant];
	const id = `com.appelent.fairway${suffix}`;
	return {
		...config,
		name,
		slug: "fairway",
		scheme,
		icon: `./assets/images/icon${icon}.png`,
		ios: {
			...config.ios,
			bundleIdentifier: id,
			appleTeamId: APPLE_TEAM_ID,
			// The store icon follows the iOS 18+ dark and tinted home screens;
			// badged install variants keep one icon so the label stays visible.
			icon: icon
				? `./assets/images/icon${icon}.png`
				: {
						light: "./assets/images/icon.png",
						dark: "./assets/images/icon-dark.png",
						tinted: "./assets/images/icon-tinted.png",
					},
		},
		android: {
			...config.android,
			package: id,
			adaptiveIcon: {
				...config.android?.adaptiveIcon,
				foregroundImage: `./assets/images/android-icon-foreground${icon}.png`,
			},
			config: {
				...config.android?.config,
				// Google Maps SDK key for the satellite hole view on Android
				// (iOS uses Apple Maps, no key). Build-time, not EXPO_PUBLIC_.
				googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY },
			},
		},
		extra: { ...config.extra, appVariant: variant },
	};
};
