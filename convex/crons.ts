import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { viaScheduler } from "./jobFailures";

const crons = cronJobs();

// A new cron runs its target through `jobFailures.runCron` with
// `viaScheduler(target, args)`, so a failed run is a failed scheduled job that
// the report below sends to Sentry (APP-1032).
crons.interval(
	"report failed jobs to Sentry",
	{ minutes: 60 },
	internal.jobFailures.report,
	{},
);

// Photos never attached to a suggestion, or whose suggestion was handled by
// hand (APP-2064). Daily is plenty: the limit per user is five.
crons.daily(
	"delete stale suggestion photos",
	{ hourUTC: 3, minuteUTC: 17 },
	internal.jobFailures.runCron,
	viaScheduler(internal.suggestionPhotos.cleanup, {}),
);

export default crons;
