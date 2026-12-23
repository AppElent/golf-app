import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";
import { shareDataExport } from "./data-export";

const written: { uri: string; text: string }[] = [];
jest.mock("expo-file-system", () => {
	class Directory {
		uri: string;
		exists = false;
		constructor(parent: { uri: string }, name: string) {
			this.uri = `${parent.uri}/${name}`;
		}
		delete() {}
		create() {}
	}
	class File {
		uri: string;
		constructor(dir: { uri: string }, name: string) {
			this.uri = `${dir.uri}/${name}`;
		}
		create() {}
		write(text: string) {
			written.push({ uri: this.uri, text });
		}
	}
	return { Directory, File, Paths: { cache: { uri: "file:///cache" } } };
});

jest.mock("expo-sharing", () => ({ shareAsync: jest.fn(async () => {}) }));

const platform = Platform.OS;
afterEach(() => {
	Platform.OS = platform;
});

beforeEach(() => {
	jest.restoreAllMocks();
	written.length = 0;
	jest.spyOn(Share, "share").mockResolvedValue({
		action: "sharedAction",
		activityType: undefined,
	});
});

it("writes every page to one JSON file and shares the file", async () => {
	const fetchPage = jest
		.fn()
		.mockResolvedValueOnce({
			tables: { clubs: [{ _id: "c1" }] },
			catalog: { courses: [], tees: [] },
			next: { table: "rounds", cursor: null },
		})
		.mockResolvedValueOnce({
			tables: { rounds: [{ _id: "r1" }] },
			catalog: { courses: [], tees: [] },
			next: null,
		});

	await shareDataExport(fetchPage, async () => null);

	expect(fetchPage).toHaveBeenCalledTimes(2);
	expect(written).toHaveLength(1);
	expect(written[0].uri).toMatch(
		/^file:\/\/\/cache\/data-export\/fairway-data-\d{4}-\d{2}-\d{2}\.json$/,
	);
	expect(JSON.parse(written[0].text)).toMatchObject({
		format: "fairway-data-export",
		tables: { clubs: [{ _id: "c1" }], rounds: [{ _id: "r1" }] },
	});
	expect(Share.share).toHaveBeenCalledWith({ url: written[0].uri });
});

it("shares nothing when a page fails", async () => {
	const fetchPage = jest.fn().mockRejectedValue(new Error("offline"));
	await expect(shareDataExport(fetchPage, async () => null)).rejects.toThrow(
		"offline",
	);
	expect(Share.share).not.toHaveBeenCalled();
});

it("puts each scorecard photo in the file", async () => {
	const fetchPage = jest.fn().mockResolvedValueOnce({
		tables: {
			suggestionPhotos: [{ _id: "p1", download: "/suggestions/photo/p1" }],
		},
		catalog: { courses: [], tees: [] },
		next: null,
	});
	const fetchPhoto = jest.fn(async () => ({
		contentType: "image/jpeg",
		bytes: new Uint8Array([0xff, 0xd8, 0xff]),
	}));

	await shareDataExport(fetchPage, fetchPhoto);

	expect(fetchPhoto).toHaveBeenCalledWith("/suggestions/photo/p1");
	const data = JSON.parse(written[0].text);
	expect(data.tables.suggestionPhotos[0].photo).toBe(
		"data:image/jpeg;base64,/9j/",
	);
});

it("shares the file itself on Android, not its text", async () => {
	Platform.OS = "android";
	const fetchPage = jest.fn().mockResolvedValueOnce({
		tables: { clubs: [{ _id: "c1" }] },
		catalog: { courses: [], tees: [] },
		next: null,
	});

	await shareDataExport(fetchPage, async () => null);

	expect(written).toHaveLength(1);
	expect(Sharing.shareAsync).toHaveBeenCalledWith(written[0].uri, {
		mimeType: "application/json",
	});
	expect(Share.share).not.toHaveBeenCalled();
});
