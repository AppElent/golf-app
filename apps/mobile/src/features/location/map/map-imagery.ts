import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Whether this build can show a map: iOS draws Apple Maps; Android needs a
 * Google Maps key in the build (docs/runbooks/mobile.md), or the Google SDK
 * refuses to start.
 */
export const HAS_MAP_IMAGERY =
	Platform.OS === "ios" ||
	Boolean(Constants.expoConfig?.android?.config?.googleMaps?.apiKey);
