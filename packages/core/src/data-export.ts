/**
 * "Export my data" (features.ts `data-export`): the file web and mobile hand
 * the user. Convex serves the user's rows in bounded pages
 * (`account.exportPage`); `collectExport` walks them and builds the file, so
 * both apps write the same format.
 */

/** The `format` field, so a reader can tell the file is a Fairway export. */
export const EXPORT_FORMAT = "fairway-data-export";

/** Bumped when a reader of an older file would misread a newer one. */
export const EXPORT_VERSION = 1;

/** Where the next page starts: a table and its pagination cursor. */
export interface ExportStep {
	table: string;
	cursor: string | null;
}

/** A shared catalog row a user's row refers to (a round's course or tee). */
export interface CatalogRef {
	_id: string;
}

/** One page from `account.exportPage`. */
export interface ExportPage {
	/** Rows per table; a page lists every table it covers, empty or not. */
	tables: Record<string, readonly unknown[]>;
	/** Catalog courses and tees the page's rows name, so the file reads on its own. */
	catalog: { courses: readonly CatalogRef[]; tees: readonly CatalogRef[] };
	next: ExportStep | null;
}

export interface DataExport {
	format: typeof EXPORT_FORMAT;
	version: typeof EXPORT_VERSION;
	/** ISO 8601. */
	exportedAt: string;
	/** Every user-owned table, keyed by its Convex table name. */
	tables: Record<string, unknown[]>;
	/** Shared catalog rows referred to above; not the user's data. */
	catalog: { courses: CatalogRef[]; tees: CatalogRef[] };
}

/** Far above any real account; stops a server that never says done. */
const MAX_PAGES = 10_000;

/** Fetches every page, from the first (`undefined`) until `next` is null. */
export async function collectExport(
	fetchPage: (step: ExportStep | undefined) => Promise<ExportPage>,
	now: Date = new Date(),
): Promise<DataExport> {
	const tables: Record<string, unknown[]> = {};
	const courses = new Map<string, CatalogRef>();
	const tees = new Map<string, CatalogRef>();
	let step: ExportStep | undefined;
	for (let pages = 0; ; pages++) {
		if (pages === MAX_PAGES) throw new Error("Export did not finish.");
		const page = await fetchPage(step);
		for (const [table, rows] of Object.entries(page.tables)) {
			tables[table] ??= [];
			tables[table].push(...rows);
		}
		for (const c of page.catalog.courses) courses.set(c._id, c);
		for (const t of page.catalog.tees) tees.set(t._id, t);
		if (!page.next) break;
		step = page.next;
	}
	return {
		format: EXPORT_FORMAT,
		version: EXPORT_VERSION,
		exportedAt: now.toISOString(),
		tables,
		catalog: { courses: [...courses.values()], tees: [...tees.values()] },
	};
}

/** A `suggestionPhotos` row as the export serves it (APP-2064). */
interface ExportedPhoto {
	download?: unknown;
	photo?: string;
}

/**
 * Put every suggestion photo the export lists into the file, as a data URL
 * in its row's `photo`, so one file holds everything. `fetchPhoto` reads the
 * row's owner-only `download` path (`GET /suggestions/photo/<id>` with the
 * user's token). A photo the maintainers handled in between is gone: its row
 * is kept without `photo`.
 */
export async function attachSuggestionPhotos(
	data: DataExport,
	fetchPhoto: (
		path: string,
	) => Promise<{ contentType: string; bytes: Uint8Array } | null>,
): Promise<DataExport> {
	const rows = (data.tables.suggestionPhotos ?? []) as ExportedPhoto[];
	for (const row of rows) {
		if (typeof row.download !== "string") continue;
		const file = await fetchPhoto(row.download);
		if (file)
			row.photo = `data:${file.contentType};base64,${toBase64(file.bytes)}`;
	}
	return data;
}

const BASE64 =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Standard base64, without relying on `btoa` or `Buffer` (web and Hermes). */
export function toBase64(bytes: Uint8Array): string {
	let out = "";
	let i = 0;
	for (; i + 2 < bytes.length; i += 3) {
		const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
		out +=
			BASE64[(n >> 18) & 63] +
			BASE64[(n >> 12) & 63] +
			BASE64[(n >> 6) & 63] +
			BASE64[n & 63];
	}
	const rest = bytes.length - i;
	if (rest === 1) {
		const n = bytes[i] << 16;
		out += `${BASE64[(n >> 18) & 63]}${BASE64[(n >> 12) & 63]}==`;
	} else if (rest === 2) {
		const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
		out += `${BASE64[(n >> 18) & 63]}${BASE64[(n >> 12) & 63]}${BASE64[(n >> 6) & 63]}=`;
	}
	return out;
}

/** Indented, so the file is readable as is. */
export function serializeExport(data: DataExport): string {
	return JSON.stringify(data, null, 2);
}

/** `fairway-data-2026-11-18.json`, in the user's local date. */
export function exportFileName(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `fairway-data-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
