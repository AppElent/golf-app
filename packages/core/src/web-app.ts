// Fairway's web app, where courses are authored (ADR 0001). The phone links
// here to type in a scorecard course (APP-1251). Phone builds for preview and
// production both use production Convex, so they link to production web.
// Pure data: no imports, so it runs on web, Worker, Convex, and Hermes.

export const FAIRWAY_WEB_URL = "https://fairway.appelent.nl";

/** The web page that makes a course from a club's scorecard. */
export const NEW_SCORECARD_COURSE_URL = `${FAIRWAY_WEB_URL}/courses/new`;
