import {
	memorySkillFiles,
	type SkillCatalog,
	SkillsExtension,
} from "@modelcontextprotocol/server/ext/skills";
import { MCP_SCOPES } from "../auth";

/**
 * The scopes a skill needs to be listed: every tool it walks through must
 * exist for the connection. A skill never grants access: tools, scopes, and
 * the backend still decide. Skills about writes need the write scope, as
 * their tools do, and the read scope for the lookups before them.
 */
export const SKILL_SCOPES = {
	"log-a-past-round": ["read", "write"],
	"review-my-game": ["read"],
} as const satisfies Record<string, readonly ("read" | "write")[]>;

export type SkillName = keyof typeof SKILL_SCOPES;

/** Every file under `skills/<name>/`, bundled at build time (Workers have no file system). */
const FILES = import.meta.glob<string>("./*/**/*.md", {
	query: "?raw",
	import: "default",
	eager: true,
});

/** `./review-my-game/SKILL.md` → `review-my-game/SKILL.md`. */
export function skillFiles(): Record<string, string> {
	const files: Record<string, string> = {};
	for (const [path, text] of Object.entries(FILES))
		files[path.replace(/^\.\//, "")] = text;
	return files;
}

export function skillNamesFor(scopes: ReadonlySet<string>): SkillName[] {
	return (Object.keys(SKILL_SCOPES) as SkillName[]).filter((name) =>
		SKILL_SCOPES[name].every((scope) => scopes.has(MCP_SCOPES[scope])),
	);
}

/** One catalog per scope set, built once per isolate; they hold no user data. */
const catalogs = new Map<string, Promise<SkillCatalog>>();

export function skillCatalogFor(
	scopes: ReadonlySet<string>,
): Promise<SkillCatalog> | undefined {
	const names = skillNamesFor(scopes);
	if (names.length === 0) return undefined;
	const key = names.join(",");
	let catalog = catalogs.get(key);
	if (!catalog) {
		const files = Object.fromEntries(
			Object.entries(skillFiles()).filter(([path]) =>
				names.includes(path.split("/")[0] as SkillName),
			),
		);
		catalog = SkillsExtension.load(memorySkillFiles(files), { strict: true });
		catalogs.set(key, catalog);
	}
	return catalog;
}
