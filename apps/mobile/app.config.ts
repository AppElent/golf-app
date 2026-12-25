/**
 * One identity per EAS profile, so production, preview and development builds
 * install side by side. `app.json` holds everything shared; this file only
 * swaps the per-variant name, scheme, bundle ID, package and icon (a DEV or
 * PREVIEW badge; see `assets/images/README.md`).
 *
 * `APP_VARIANT` is set per profile in `eas.json`. Unset means a local
 * development build, so a local run never replaces a store install.
 */
import type { ConfigContext, ExpoConfig } from "expo/config";
// The Apple Developer team (docs/runbooks/mobile.md) comes from the links
// module. `@bacons/apple-targets` signs the watch app and its complications
// with it; without it the plugin warns and those targets have no team
// (APP-1106).
import {
	APP_LINK_HOST,
	APPLE_TEAM_ID,
	iosAssociatedDomains,
} from "./src/lib/app-links.ts";

type AppVariant = "development" | "preview" | "production";

const VARIANTS = {
	production: { suffix: "", name: "Fairway", scheme: "fairway", icon: "" },
	preview: {
		suffix: ".preview",
		name: "Fairway Preview",
		scheme: "fairway-preview",
		icon: "-preview",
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
			// Universal links and saved website logins (APP-124). Production and
			// Preview share the production backend and claim its web host;
			// development claims nothing, so a local build never takes the links.
			...iosAssociatedDomains(
				APP_LINK_HOST,
				variant === "production" || variant === "preview",
			),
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
		extra: {
			...config.extra,
			appVariant: variant,
			// Expo strips `android.config` from the runtime config, so the app
			// learns here whether the build carries a Google Maps key.
			hasGoogleMapsKey: Boolean(process.env.GOOGLE_MAPS_ANDROID_API_KEY),
		},
	};
};
