import { openBrowser, showAlert } from "../../monitoring/native-presentation";

/**
 * Opens a page in the in-app browser, and says so when it cannot instead of
 * doing nothing: Android rejects when no browser can open the link, iOS when
 * another browser sheet is still open. Shake-to-report waits until it closes.
 */
export async function openInBrowser(
	url: string,
	failure: { title: string; message: string },
) {
	try {
		await openBrowser(url);
	} catch {
		showAlert(failure.title, failure.message);
	}
}
