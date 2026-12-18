/**
 * Jest, and only inside `apps/mobile`. `jest-expo` is the only maintained preset
 * that transforms Flow-typed `node_modules` (`react-native`, every `expo-*`).
 *
 * `transformIgnorePatterns` is the fiddly part under pnpm. Packages do not live
 * at `node_modules/<name>` but at `node_modules/.pnpm/<name>@<version>/node_modules/<name>`,
 * so the usual `node_modules/(?!expo|react-native|…)` allow-list matches at the
 * *first* `node_modules/` — where the next segment is `.pnpm` — and refuses to
 * transform anything. Matching the package name anywhere in the path instead is
 * what makes the Flow-typed Expo packages transformable here.
 */

/** Everything whose source Jest must run through Babel rather than `require` raw. */
const mustTransform = [
	"@expo",
	"@react-native",
	"expo",
	"expo-.*",
	"jest-expo",
	"react-native",
	"react-native-.*",
	// ESM only; expo-router's stack imports it.
	"standard-navigation",
].join("|");

module.exports = {
	preset: "jest-expo",
	// Parallel agent runs share one Mac's memory; CI keeps Jest's default.
	...(process.env.CI ? {} : { maxWorkers: "25%" }),
	setupFiles: ["<rootDir>/jest.setup.ts"],
	// Jest always loads `.mjs` as native ESM, which it runs only with a flag.
	// `src/updates/ota-label.mjs` (developer-home's file, copied unchanged) is
	// therefore read through a CommonJS loader in tests; see jest.ota-label.js.
	moduleNameMapper: { "/ota-label\\.mjs$": "<rootDir>/jest.ota-label.js" },
	testMatch: [
		"<rootDir>/src/**/*.test.ts",
		"<rootDir>/src/**/*.test.tsx",
		"<rootDir>/plugins/**/*.test.js",
	],
	// Both separators: on Windows these patterns are tested against backslash paths.
	transformIgnorePatterns: [
		`node_modules[\\\\/](?!([^\\\\/]+[\\\\/])*(${mustTransform})[\\\\/])`,
	],
};
