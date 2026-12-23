import { SUGGESTION_PHOTO_EDGE } from "@fairway/core/course-suggestion";
import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { holdShakeToReport } from "../../../monitoring/shake-to-report";

/**
 * A scorecard photo from the camera or the library, resized on the phone to a
 * long edge of 2048 px, JPEG quality 0.7 (typically under 1.5 MB), with a new
 * upload key. Null when the user cancelled or refused the camera.
 */
export async function pickScorecardPhoto(
	source: "camera" | "library",
): Promise<{ uri: string; uploadKey: string } | null> {
	// The library is the system picker, which needs no photo-library access;
	// only the camera asks.
	if (source === "camera") {
		const permission = await ImagePicker.requestCameraPermissionsAsync();
		if (!permission.granted) return null;
	}
	const options: ImagePicker.ImagePickerOptions = {
		mediaTypes: ["images"],
		quality: 1,
	};
	// A shake while the picker is up is the picker's, not a bug report.
	const release = holdShakeToReport();
	let result: ImagePicker.ImagePickerResult;
	try {
		result =
			source === "camera"
				? await ImagePicker.launchCameraAsync(options)
				: await ImagePicker.launchImageLibraryAsync(options);
	} finally {
		release();
	}
	const asset = result.canceled ? null : result.assets[0];
	if (!asset) return null;
	const context = ImageManipulator.manipulate(asset.uri);
	if (Math.max(asset.width, asset.height) > SUGGESTION_PHOTO_EDGE) {
		context.resize(
			asset.width >= asset.height
				? { width: SUGGESTION_PHOTO_EDGE, height: null }
				: { width: null, height: SUGGESTION_PHOTO_EDGE },
		);
	}
	const image = await context.renderAsync();
	const saved = await image.saveAsync({
		compress: 0.7,
		format: SaveFormat.JPEG,
	});
	return { uri: saved.uri, uploadKey: Crypto.randomUUID() };
}

/** The resized photo's bytes, for the upload. */
export function photoBytes(uri: string): Promise<ArrayBuffer> {
	return new File(uri).arrayBuffer();
}
