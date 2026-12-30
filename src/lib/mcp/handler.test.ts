// @vitest-environment node
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import type { McpAccess } from "./auth";
import { type FairwayMcpOptions, handleFairwayMcpRequest } from "./handler";
import { INSTRUCTIONS } from "./server";
import { SKILL_SCOPES, skillFiles, skillNamesFor } from "./skills";
import type { FairwayBackend } from "./tools/define";

const ORIGIN = "https://fairway.example";
const READ = ["fairway:read"];
const WRITE = ["fairway:write"];
const READ_WRITE = [...READ, ...WRITE];
const READ_TOOLS = [
	"get_course",
	"get_current_user",
	"get_round",
	"get_stats",
	"list_courses",
	"list_rounds",
];
const WRITE_TOOLS = ["log_past_round", "update_round"];

type Call = { kind: "query" | "mutation"; name: string; args: unknown };
type Responses = Record<string, (args: never) => unknown>;

const COURSE = {
	course: { _id: "course_1", name: "De Haar", city: "Utrecht" },
	tees: [
		{
			_id: "tee_1",
			name: "Yellow",
			color: "yellow",
			courseRating: 71.2,
			slopeRating: 128,
		},
	],
	holes: Array.from({ length: 18 }, (_, i) => ({
		_id: `hole_${i}`,
		ref: String(i + 1),
		number: i + 1,
		par: i % 3 === 0 ? 3 : 4,
		strokeIndex: i + 1,
		lengthMeters: 300 + i,
	})),
	geometry: [{ huge: "polygons" }],
};

const DETAIL = {
	round: {
		_id: "round_1",
		status: "finished",
		startedAt: Date.parse("2026-11-20T09:00:00Z"),
		format: "stableford",
		players: [{ name: "Ada", handicapIndex: 18, playingHandicap: 20 }],
		scoreDifferential: 19.4,
		notes: "Windy",
		userId: "user_1",
		holeRefs: ["1", "2", "3"],
	},
	course: { _id: "course_1", name: "De Haar" },
	tee: { _id: "tee_1", name: "Yellow", courseRating: 71.2, slopeRating: 128 },
	holes: [
		{ ref: "1", par: 3, strokeIndex: 1, lengthMeters: 150 },
		{ ref: "2", par: 4, strokeIndex: 2, lengthMeters: 320 },
		{ ref: "3", par: 5, strokeIndex: 3 },
	],
	scores: [
		{
			_id: "s1",
			_creationTime: 1,
			updatedAt: 2,
			roundId: "round_1",
			holeIndex: 0,
			playerIndex: 0,
			strokes: 4,
			putts: 2,
		},
		{
			_id: "s2",
			_creationTime: 1,
			updatedAt: 2,
			roundId: "round_1",
			holeIndex: 1,
			playerIndex: 0,
			strokes: 5,
			teeClub: "3w",
			teeClubId: "club_1",
		},
	],
};

const history = (startedAt: string, holeCount: number, vsPar: number) => ({
	_id: `round_${startedAt}`,
	startedAt: Date.parse(startedAt),
	courseName: "De Haar",
	loopLabel: null,
	format: "stroke",
	holeCount,
	differential: 20,
	owner: {
		strokes: 72 + vsPar,
		vsPar,
		putts: 30,
		holesWithPutts: holeCount,
		firMade: 5,
		firEligible: 10,
		firMissLeft: 2,
		firMissRight: 3,
		girMade: 4,
		girHoles: holeCount,
	},
});

const HISTORY = [
	history("2026-11-20T09:00:00Z", 18, 20),
	history("2026-11-10T09:00:00Z", 18, 14),
	history("2026-10-05T09:00:00Z", 9, 8),
];

const DEFAULTS: Responses = {
	"settings:get": () => ({
		units: "m",
		homeCourseId: "course_1",
		handicapIndex: 18.2,
	}),
	"rounds:history": () => HISTORY,
	"courses:list": () => [
		{ _id: "course_1", name: "De Haar", city: "Utrecht" },
		{ _id: "course_2", name: "Welderen", city: "Elst", ownerId: "user_1" },
	],
	"courses:get": () => COURSE,
	"rounds:detail": () => DETAIL,
	"rounds:logPast": () => "round_1",
	"rounds:amend": () => null,
};

function fakeBackend(responses: Responses = {}) {
	const calls: Call[] = [];
	const all = { ...DEFAULTS, ...responses };
	const run = (kind: Call["kind"]) => async (reference: never, args: never) => {
		const name = getFunctionName(reference);
		calls.push({ kind, name, args });
		const respond = all[name];
		if (!respond) throw new Error(`unexpected call ${name}`);
		return respond(args);
	};
	const backend = {
		query: run("query"),
		mutation: run("mutation"),
	} as unknown as FairwayBackend;
	return { backend, calls };
}

function options(
	backend: FairwayBackend,
	scopes: string[] = READ_WRITE,
): FairwayMcpOptions {
	return {
		issuer: "https://clerk.example",
		verifyToken: async (token, resource): Promise<McpAccess | undefined> =>
			token === "good" && resource === `${ORIGIN}/mcp`
				? {
						userId: "user_1",
						clientId: "client_1",
						scopes: new Set(scopes),
						token,
					}
				: undefined,
		createBackend: () => backend,
		fetchUserInfo: async () => ({
			name: "Ada Lovelace",
			given_name: "Ada",
			email: "ada@example.com",
		}),
		now: () => new Date("2026-11-29T12:00:00Z"),
	};
}

/** A 2025-era request: plain JSON-RPC, no per-request envelope. */
function rpc(
	method: string,
	params?: unknown,
	init: { token?: string | null; origin?: string } = {},
) {
	const headers = new Headers({
		accept: "application/json, text/event-stream",
		"content-type": "application/json",
	});
	const token = init.token === undefined ? "good" : init.token;
	if (token) headers.set("authorization", `Bearer ${token}`);
	if (init.origin) headers.set("origin", init.origin);
	return new Request(`${ORIGIN}/mcp`, {
		method: "POST",
		headers,
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});
}

/** Protocol revision 2026-07-28: every request carries its envelope. */
const REVISION = "2026-07-28";
function modern(
	method: string,
	params: Record<string, unknown> = {},
	capabilities: Record<string, unknown> = {},
) {
	const headers = new Headers({
		accept: "application/json, text/event-stream",
		"content-type": "application/json",
		authorization: "Bearer good",
		"mcp-protocol-version": REVISION,
		"mcp-method": method,
	});
	const name = params.name ?? params.uri;
	if (typeof name === "string") headers.set("mcp-name", name);
	return new Request(`${ORIGIN}/mcp`, {
		method: "POST",
		headers,
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method,
			params: {
				...params,
				_meta: {
					"io.modelcontextprotocol/protocolVersion": REVISION,
					"io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
					"io.modelcontextprotocol/clientCapabilities": capabilities,
				},
			},
		}),
	});
}

type Rpc<T> = { result?: T; error?: { code: number; message: string } };

async function send<T>(
	request: Request,
	backend: FairwayBackend = fakeBackend().backend,
	scopes: string[] = READ_WRITE,
): Promise<Rpc<T>> {
	const response = await handleFairwayMcpRequest(
		request,
		options(backend, scopes),
	);
	expect(response.status).toBe(200);
	return (await response.json()) as Rpc<T>;
}

type ToolResult = {
	resultType?: string;
	isError?: boolean;
	content: { text: string }[];
	structuredContent?: Record<string, unknown>;
	inputRequests?: Record<
		string,
		{ method: string; params: { message: string } }
	>;
};

async function callTool(
	name: string,
	args: Record<string, unknown>,
	{
		backend = fakeBackend().backend,
		scopes = READ_WRITE,
	}: { backend?: FairwayBackend; scopes?: string[] } = {},
) {
	const reply = await send<ToolResult>(
		rpc("tools/call", { name, arguments: args }),
		backend,
		scopes,
	);
	return reply;
}

async function listTools(scopes: string[]) {
	const reply = await send<{
		tools: {
			name: string;
			annotations: {
				readOnlyHint: boolean;
				destructiveHint?: boolean;
				idempotentHint?: boolean;
			};
			inputSchema: { properties: Record<string, unknown> };
		}[];
	}>(rpc("tools/list"), undefined, scopes);
	return reply.result?.tools ?? [];
}

describe("Fairway MCP endpoint", () => {
	it("challenges unauthenticated requests with resource metadata", async () => {
		const response = await handleFairwayMcpRequest(
			rpc("initialize", {}, { token: null }),
			options(fakeBackend().backend),
		);
		expect(response.status).toBe(401);
		const challenge = response.headers.get("www-authenticate");
		expect(challenge).toContain(
			`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
		);
		expect(challenge).toContain("fairway:read fairway:write");
	});

	it("rejects invalid, expired and wrong-audience tokens as invalid_token", async () => {
		const response = await handleFairwayMcpRequest(
			rpc("tools/list", {}, { token: "expired" }),
			options(fakeBackend().backend),
		);
		expect(response.status).toBe(401);
		expect(response.headers.get("www-authenticate")).toContain(
			'error="invalid_token"',
		);
	});

	it("rejects tokens without a Fairway scope", async () => {
		const response = await handleFairwayMcpRequest(
			rpc("tools/list"),
			options(fakeBackend().backend, ["openid", "profile"]),
		);
		expect(response.status).toBe(403);
		expect(response.headers.get("www-authenticate")).toContain(
			'error="insufficient_scope"',
		);
	});

	it("rejects browser origins outside the allowlist", async () => {
		const blocked = await handleFairwayMcpRequest(
			rpc("tools/list", {}, { origin: "https://evil.example" }),
			options(fakeBackend().backend),
		);
		expect(blocked.status).toBe(403);
		const allowed = await handleFairwayMcpRequest(
			rpc("tools/list", {}, { origin: "https://claude.ai" }),
			options(fakeBackend().backend),
		);
		expect(allowed.headers.get("access-control-allow-origin")).toBe(
			"https://claude.ai",
		);
	});

	it("answers GET and DELETE with 405 because the server is stateless", async () => {
		for (const method of ["GET", "DELETE"]) {
			const response = await handleFairwayMcpRequest(
				new Request(`${ORIGIN}/mcp`, {
					method,
					headers: { authorization: "Bearer good" },
				}),
				options(fakeBackend().backend),
			);
			expect(response.status).toBe(405);
		}
	});

	it("initializes with short instructions and the Fairway icon", async () => {
		const init = await send<{
			serverInfo: { name: string; icons: unknown[]; websiteUrl: string };
			instructions: string;
		}>(
			rpc("initialize", {
				protocolVersion: "2025-11-25",
				capabilities: {},
				clientInfo: { name: "vitest", version: "1.0.0" },
			}),
		);
		expect(init.result?.serverInfo.name).toBe("fairway");
		expect(init.result?.serverInfo.websiteUrl).toBe(
			"https://fairway.appelent.nl",
		);
		expect(init.result?.serverInfo.icons).toHaveLength(1);
		expect(init.result?.instructions).toContain("idempotencyKey");
		expect(INSTRUCTIONS.length).toBeLessThan(1000);
	});

	it("lists only read tools for a read-only grant", async () => {
		const tools = await listTools(READ);
		expect(tools.map((tool) => tool.name).sort()).toEqual(READ_TOOLS);
		expect(tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
	});

	it("lists only write tools for a write-only grant", async () => {
		const tools = await listTools(WRITE);
		expect(tools.map((tool) => tool.name).sort()).toEqual(WRITE_TOOLS);
		for (const tool of tools) {
			expect(tool.annotations).toMatchObject({
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: true,
			});
		}
	});

	it("lists every tool for a read and write grant, and no delete tool", async () => {
		const names = (await listTools(READ_WRITE)).map((tool) => tool.name);
		expect(names.sort()).toEqual([...READ_TOOLS, ...WRITE_TOOLS].sort());
		expect(names.some((name) => /delete|remove/.test(name))).toBe(false);
	});

	it("refuses a write tool on a read-only grant without calling Convex", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await callTool(
			"update_round",
			{ idempotencyKey: "u-1", roundId: "round_1", notes: "x" },
			{ backend, scopes: READ },
		);
		expect(reply.error?.code).toBe(-32602);
		expect(calls).toEqual([]);
	});

	it("answers an unknown tool and invalid arguments as errors", async () => {
		const unknown = await callTool("drop_tables", {});
		expect(unknown.error?.code).toBe(-32602);
		const { backend, calls } = fakeBackend();
		const invalid = await callTool(
			"log_past_round",
			{ idempotencyKey: "k", courseId: "course_1" },
			{ backend },
		);
		expect(invalid.error ?? invalid.result?.isError).toBeTruthy();
		expect(calls.filter((call) => call.kind === "mutation")).toEqual([]);
	});
});

describe("Fairway MCP read tools", () => {
	it("get_current_user names the account, scopes, time and handicap", async () => {
		const reply = await callTool("get_current_user", {});
		expect(reply.result?.structuredContent).toEqual({
			userId: "user_1",
			name: "Ada Lovelace",
			email: "ada@example.com",
			scopes: READ_WRITE,
			serverTime: "2026-11-29T12:00:00.000Z",
			profileHandicapIndex: 18.2,
			wouldBeIndex: 18,
			countedDifferentials: 3,
			units: "m",
			homeCourseId: "course_1",
		});
		expect(JSON.parse(reply.result?.content[0].text ?? "")).toEqual(
			reply.result?.structuredContent,
		);
	});

	it("list_courses filters by name or city and marks own copies", async () => {
		const reply = await callTool("list_courses", { query: "elst" });
		expect(reply.result?.structuredContent).toEqual({
			courses: [
				{
					courseId: "course_2",
					name: "Welderen",
					city: "Elst",
					ownCopy: true,
				},
			],
		});
	});

	it("get_course returns tees, holes and loops without geometry", async () => {
		const reply = await callTool("get_course", { courseId: "course_1" });
		const course = reply.result?.structuredContent as {
			tees: unknown[];
			holes: unknown[];
			loops: { label: string; holeRefs: string[] }[];
		};
		expect(course.tees).toEqual([
			{
				teeId: "tee_1",
				name: "Yellow",
				color: "yellow",
				courseRating: 71.2,
				slopeRating: 128,
			},
		]);
		expect(course.holes).toHaveLength(18);
		expect(course.loops.map((loop) => loop.label)).toEqual([
			"1–9",
			"10–18",
			"All holes",
		]);
		expect(course.loops[2].holeRefs).toHaveLength(18);
		expect(JSON.stringify(course)).not.toContain("polygons");
	});

	it("get_course answers a missing course as not found", async () => {
		const { backend } = fakeBackend({ "courses:get": () => null });
		const reply = await callTool(
			"get_course",
			{ courseId: "nope" },
			{ backend },
		);
		expect(reply.result?.isError).toBe(true);
		expect(reply.result?.content[0].text).toContain("Course not found");
	});

	it("list_rounds filters by date and limits", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await callTool(
			"list_rounds",
			{ from: "2026-11-01", to: "2026-11-20", limit: 1 },
			{ backend },
		);
		const result = reply.result?.structuredContent as {
			rounds: { playedAt: string; strokes: number }[];
			more: boolean;
		};
		expect(result.rounds).toEqual([
			expect.objectContaining({
				playedAt: "2026-11-20T09:00:00.000Z",
				strokes: 92,
				vsPar: 20,
			}),
		]);
		expect(result.more).toBe(true);
		// The period goes to Convex, which bounds it before the 200-round scan.
		expect(calls[0].args).toEqual({
			from: Date.parse("2026-11-01"),
			to: Date.parse("2026-11-20") + 86_400_000 - 1,
			limit: 200,
			teamRounds: true,
		});
	});

	it("list_rounds refuses a bad date", async () => {
		const reply = await callTool("list_rounds", { from: "yesterday" });
		expect(reply.result?.isError).toBe(true);
		expect(reply.result?.content[0].text).toContain("ISO 8601");
	});

	it("get_round returns holes from 1 with their scores and notes", async () => {
		const reply = await callTool("get_round", { roundId: "round_1" });
		const round = reply.result?.structuredContent as Record<string, unknown>;
		expect(round).toMatchObject({
			roundId: "round_1",
			status: "finished",
			notes: "Windy",
			scoreDifferential: 19.4,
			course: { courseId: "course_1", name: "De Haar" },
		});
		expect(round.holes).toEqual([
			{
				hole: 1,
				ref: "1",
				par: 3,
				strokeIndex: 1,
				lengthMeters: 150,
				scores: [{ player: 0, strokes: 4, putts: 2 }],
			},
			{
				hole: 2,
				ref: "2",
				par: 4,
				strokeIndex: 2,
				lengthMeters: 320,
				scores: [{ player: 0, strokes: 5, teeClub: "3w" }],
			},
			// An unscored hole stays listed.
			{
				hole: 3,
				ref: "3",
				par: 5,
				strokeIndex: 3,
				lengthMeters: null,
				scores: [],
			},
		]);
		expect(JSON.stringify(round)).not.toContain("user_1");
	});

	it.each([
		["gone", () => null],
		[
			"simulated",
			() => ({ ...DETAIL, round: { ...DETAIL.round, simulated: true } }),
		],
	])("get_round answers a %s round as not found", async (_, detail) => {
		const { backend } = fakeBackend({ "rounds:detail": detail });
		const reply = await callTool(
			"get_round",
			{ roundId: "round_1" },
			{ backend },
		);
		expect(reply.result?.isError).toBe(true);
		expect(reply.result?.content[0].text).toContain("Round not found");
	});

	it("get_stats summarises a period with rounds per month and best rounds", async () => {
		const reply = await callTool("get_stats", { from: "2026-10-01" });
		expect(reply.result?.structuredContent).toMatchObject({
			rounds: 3,
			avgScore: 89,
			avgVsPar: 17,
			avgScore9: 80,
			roundsPerMonth: { "2026-10": 1, "2026-11": 2 },
			bestRound18: { vsPar: 14, playedAt: "2026-11-10T09:00:00.000Z" },
			bestRound9: { vsPar: 8 },
			handicap: { profileHandicapIndex: 18.2, wouldBeIndex: 18 },
		});
	});
});

const LOG = {
	idempotencyKey: "4f2c",
	courseId: "course_1",
	teeId: "tee_1",
	holeRefs: ["1", "2"],
	playedAt: "2026-11-20T09:00:00Z",
	scores: [
		{ hole: 1, strokes: 4, putts: 2 },
		{ hole: 2, strokes: 5 },
	],
	notes: "Windy",
};

describe("Fairway MCP write tools", () => {
	it("log_past_round sends an mcp: key and 0-based holes, then returns the round", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await callTool("log_past_round", LOG, { backend });
		expect(reply.result?.isError).toBeUndefined();
		expect(reply.result?.structuredContent).toMatchObject({
			roundId: "round_1",
		});
		const write = calls.find((call) => call.name === "rounds:logPast");
		expect(write?.args).toEqual({
			operationId: "mcp:4f2c",
			courseId: "course_1",
			teeId: "tee_1",
			holeRefs: ["1", "2"],
			format: "stableford",
			startedAt: Date.parse("2026-11-20T09:00:00Z"),
			playerName: "Ada",
			handicapIndex: undefined,
			scores: [
				{ holeIndex: 0, strokes: 4, putts: 2 },
				{ holeIndex: 1, strokes: 5 },
			],
			notes: "Windy",
		});
	});

	it("log_past_round shows Fairway's refusal, not internals", async () => {
		const { backend } = fakeBackend({
			"rounds:logPast": () => {
				throw new ConvexError({
					code: "operationConflict",
					message:
						"This idempotency key was already used for a different round.",
				});
			},
		});
		const reply = await callTool("log_past_round", LOG, { backend });
		expect(reply.result?.isError).toBe(true);
		expect(reply.result?.content[0].text).toBe(
			"This idempotency key was already used for a different round.",
		);
	});

	it("hides an unexpected backend failure behind a generic message", async () => {
		const { backend } = fakeBackend({
			"rounds:logPast": () => {
				throw new Error("[Request ID: abc] Server Error");
			},
		});
		const reply = await callTool("log_past_round", LOG, { backend });
		expect(reply.result?.content[0].text).toBe("The Fairway tool failed.");
	});

	it("log_past_round refuses notes over 500 characters before Convex", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await callTool(
			"log_past_round",
			{ ...LOG, notes: "x".repeat(501) },
			{ backend },
		);
		expect(reply.error ?? reply.result?.isError).toBeTruthy();
		expect(calls).toEqual([]);
	});

	it("update_round sends changed holes and notes, null clearing", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await callTool(
			"update_round",
			{
				idempotencyKey: "u-1",
				roundId: "round_1",
				scores: [{ hole: 2, strokes: 6, putts: null }],
				notes: null,
			},
			{ backend },
		);
		expect(reply.result?.structuredContent).toMatchObject({
			roundId: "round_1",
		});
		expect(calls.find((call) => call.name === "rounds:amend")?.args).toEqual({
			operationId: "mcp:u-1",
			roundId: "round_1",
			scores: [{ holeIndex: 1, strokes: 6, putts: null }],
			notes: null,
		});
	});

	it("update_round sets and clears the tee club (APP-2262)", async () => {
		const { backend, calls } = fakeBackend();
		await callTool(
			"update_round",
			{
				idempotencyKey: "u-2",
				roundId: "round_1",
				scores: [
					{ hole: 2, teeClub: " 3w " },
					{ hole: 1, teeClub: null },
				],
			},
			{ backend },
		);
		expect(
			calls.find((call) => call.name === "rounds:amend")?.args,
		).toMatchObject({
			scores: [
				{ holeIndex: 1, teeClub: "3w" },
				{ holeIndex: 0, teeClub: null },
			],
		});
	});

	it("log_past_round passes a tee club and refuses a blank one", async () => {
		const { backend, calls } = fakeBackend();
		await callTool(
			"log_past_round",
			{ ...LOG, scores: [{ hole: 2, strokes: 4, teeClub: "Driver" }] },
			{ backend },
		);
		expect(
			calls.find((call) => call.name === "rounds:logPast")?.args,
		).toMatchObject({
			scores: [{ holeIndex: 1, strokes: 4, teeClub: "Driver" }],
		});
		const blank = fakeBackend();
		const reply = await callTool(
			"log_past_round",
			{ ...LOG, scores: [{ hole: 1, strokes: 4, teeClub: "  " }] },
			{ backend: blank.backend },
		);
		expect(reply.error ?? reply.result?.isError).toBeTruthy();
		expect(blank.calls.filter((call) => call.kind === "mutation")).toEqual([]);
	});

	it("update_round needs something to change", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await callTool(
			"update_round",
			{ idempotencyKey: "u-1", roundId: "round_1" },
			{ backend },
		);
		expect(reply.result?.isError).toBe(true);
		expect(calls.filter((call) => call.kind === "mutation")).toEqual([]);
	});
});

describe("Fairway MCP skills", () => {
	type SkillEntry = {
		frontmatter: { name: string };
		resources: { uri: string; digest: string }[];
	};
	const listSkills = async (scopes: string[]) =>
		(
			await send<{ skills: SkillEntry[] }>(
				modern("skills/list"),
				undefined,
				scopes,
			)
		).result?.skills.map((skill) => skill.frontmatter.name) ?? [];

	it("lists the write skill only with read and write, which its tools need", async () => {
		expect((await listSkills(READ_WRITE)).sort()).toEqual(
			Object.keys(SKILL_SCOPES).sort(),
		);
		expect(await listSkills(READ)).toEqual(["review-my-game"]);
		// A write-only grant hides the lookups the skill starts with.
		expect(skillNamesFor(new Set(WRITE))).toEqual([]);
	});

	it("refuses to read the write skill with a read-only grant", async () => {
		const uri = "skill://log-a-past-round/SKILL.md";
		const read = await send(modern("resources/read", { uri }), undefined, READ);
		expect(read.error?.code).toBe(-32602);
	});

	it("serves a skill's text", async () => {
		const read = await send<{ contents: { text: string }[] }>(
			modern("resources/read", { uri: "skill://review-my-game/SKILL.md" }),
		);
		expect(read.result?.contents[0].text).toBe(
			skillFiles()["review-my-game/SKILL.md"],
		);
	});

	it("names only tools that exist, and keeps workflows out of the instructions", async () => {
		const names = new Set((await listTools(READ_WRITE)).map((t) => t.name));
		for (const [path, text] of Object.entries(skillFiles())) {
			const mentioned = [...text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(
				(match) => match[1],
			);
			expect(
				mentioned.filter((name) => !names.has(name)),
				path,
			).toEqual([]);
		}
		for (const tool of [...READ_TOOLS, ...WRITE_TOOLS])
			expect(INSTRUCTIONS).not.toContain(tool);
	});
});

const ELICIT = { elicitation: { form: {} } };
const logCall = (extra: Record<string, unknown> = {}) => ({
	name: "log_past_round",
	arguments: { ...LOG, ...extra },
});
const writes = (calls: Call[]) =>
	calls.filter((call) => call.kind === "mutation");

describe("Fairway MCP elicitation", () => {
	it("asks a client with form elicitation to confirm before writing", async () => {
		const { backend, calls } = fakeBackend();
		const first = await send<ToolResult>(
			modern("tools/call", logCall(), ELICIT),
			backend,
		);
		expect(first.result?.resultType).toBe("input_required");
		const request = first.result?.inputRequests?.confirm;
		expect(request?.method).toBe("elicitation/create");
		expect(request?.params.message).toBe(
			"Log a 2-hole stableford round at De Haar (Yellow) on 2026-11-20: 9 strokes over 2 holes?",
		);
		expect(writes(calls)).toHaveLength(0);

		const retry = await send<ToolResult>(
			modern(
				"tools/call",
				{
					...logCall(),
					inputResponses: {
						confirm: { action: "accept", content: { save: true } },
					},
				},
				ELICIT,
			),
			backend,
		);
		expect(retry.result?.resultType).toBe("complete");
		expect(retry.result?.structuredContent).toMatchObject({
			roundId: "round_1",
		});
		expect(writes(calls)).toHaveLength(1);
	});

	it.each([
		["declines", { action: "decline" }],
		["cancels", { action: "cancel" }],
		["unticks save", { action: "accept", content: { save: false } }],
	])("writes nothing when the user %s", async (_, answer) => {
		const { backend, calls } = fakeBackend();
		const reply = await send<ToolResult>(
			modern(
				"tools/call",
				{ ...logCall(), inputResponses: { confirm: answer } },
				ELICIT,
			),
			backend,
		);
		expect(reply.result?.structuredContent).toEqual({ saved: false });
		expect(reply.result?.content[0].text).toContain("Not saved");
		expect(writes(calls)).toHaveLength(0);
	});

	it("asks before update_round too, naming what changes", async () => {
		const reply = await send<ToolResult>(
			modern(
				"tools/call",
				{
					name: "update_round",
					arguments: {
						idempotencyKey: "u-1",
						roundId: "round_1",
						scores: [{ hole: 2, strokes: 6 }],
						notes: "Rain",
					},
				},
				ELICIT,
			),
		);
		expect(reply.result?.inputRequests?.confirm?.params.message).toBe(
			"Update scores on hole 2 and the notes of the round at De Haar on 2026-11-20?",
		);
	});

	it.each([
		["without elicitation", {}],
		["with URL elicitation only", { elicitation: { url: {} } }],
	])(
		"writes on the first call for a client %s (the chat confirms instead)",
		async (_, capabilities) => {
			const { backend, calls } = fakeBackend();
			const reply = await send<ToolResult>(
				modern("tools/call", logCall(), capabilities),
				backend,
			);
			expect(reply.result?.resultType).toBe("complete");
			expect(writes(calls)).toHaveLength(1);
		},
	);

	it("skips the question when the agent says the user gave every value", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await send<ToolResult>(
			modern("tools/call", logCall({ confirmed: true }), ELICIT),
			backend,
		);
		expect(reply.result?.resultType).toBe("complete");
		expect(writes(calls)).toHaveLength(1);
	});

	it("writes on the first call over the 2025 fallback, which cannot elicit", async () => {
		const { backend, calls } = fakeBackend();
		const reply = await send<ToolResult>(rpc("tools/call", logCall()), backend);
		expect(reply.result?.structuredContent).toMatchObject({
			roundId: "round_1",
		});
		expect(writes(calls)).toHaveLength(1);
	});

	it("tells the agent in the instructions to confirm in chat", () => {
		expect(INSTRUCTIONS).toContain("Confirm with the user");
	});
});
