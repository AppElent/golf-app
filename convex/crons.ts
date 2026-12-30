import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Photos never attached to a suggestion, or whose suggestion was handled by
// hand (APP-2064). Daily is plenty: the limit per user is five. A failed run
// reaches Sentry through the incident inbox (docs/runbooks/sentry.md).
crons.daily(
	"delete stale suggestion photos",
	{ hourUTC: 3, minuteUTC: 17 },
	internal.suggestionPhotos.cleanup,
	{},
);

export default crons;
