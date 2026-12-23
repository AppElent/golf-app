import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

/**
 * Single entry point for PR-preview seeding. Syncs the course catalog only —
 * from committed data, no network calls:
 * per-user demo rounds need a signed-in identity, which a deploy hook does
 * not have — seed one user with `seed:seedDummyData` as
 * docs/runbooks/development.md describes.
 * Safe to re-run on every push (the sync is idempotent).
 *
 * .github/workflows/preview.yml runs it through scripts/course-data/sync.mjs,
 * which first imports the catalog geometry into the preview.
 */
export const seedPreview = internalAction({
	args: {},
	handler: async (ctx): Promise<{ key: string; created: boolean }[]> => {
		const results = await ctx.runAction(internal.courseCatalog.sync, {});
		return results.map(({ key, created }) => ({ key, created }));
	},
});
