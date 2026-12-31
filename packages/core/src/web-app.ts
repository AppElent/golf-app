// Fairway's web app, where courses with a map are authored (ADR 0001), and
// the host of shared links. Phone builds for preview and production both use
// production Convex, so they link to production web.
// Pure data: no imports, so it runs on web, Worker, Convex, and Hermes.

export const FAIRWAY_WEB_URL = "https://fairway.appelent.nl";
