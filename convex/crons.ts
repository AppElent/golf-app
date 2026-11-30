import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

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

export default crons;
