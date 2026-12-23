import {
	attachSuggestionPhotos,
	collectExport,
	type ExportPage,
	type ExportStep,
	exportFileName,
	serializeExport,
} from "@fairway/core/data-export";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { share } from "../../../monitoring/native-presentation";
import { holdShakeToReport } from "../../../monitoring/shake-to-report";

/**
 * "Export my data" (features.ts `data-export`): builds the JSON file from
 * Convex's pages and opens the share sheet on it, so the user can save it to
 * Files or send it on. The folder is emptied on the next export rather than
 * after this one: `Share.share` resolves before some targets have read the file.
 * `fetchPhoto` reads each suggestion photo's owner-only download.
 */
export async function shareDataExport(
	fetchPage: (step: ExportStep | undefined) => Promise<ExportPage>,
	fetchPhoto: Parameters<typeof attachSuggestionPhotos>[1],
) {
	const now = new Date();
	// Scorecard photos go in the file itself (APP-2064), so one file holds all.
	const data = await attachSuggestionPhotos(
		await collectExport(fetchPage, now),
		fetchPhoto,
	);
	const dir = new Directory(Paths.cache, "data-export");
	if (dir.exists) dir.delete();
	dir.create();
	const file = new File(dir, exportFileName(now));
	file.create();
	file.write(serializeExport(data));
	if (Platform.OS === "android") {
		// React Native's Android share takes text only, which photos make too
		// big to pass; expo-sharing hands over the file itself.
		await shareFileOnAndroid(file.uri);
		return;
	}
	await share({ url: file.uri });
}

async function shareFileOnAndroid(uri: string) {
	const release = holdShakeToReport();
	try {
		await Sharing.shareAsync(uri, { mimeType: "application/json" });
	} finally {
		release();
	}
}
