/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as accountPortal from "../accountPortal.js";
import type * as catalog_index from "../catalog/index.js";
import type * as clubs from "../clubs.js";
import type * as competitions from "../competitions.js";
import type * as courseCatalog from "../courseCatalog.js";
import type * as courses from "../courses.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as jobFailures from "../jobFailures.js";
import type * as lib from "../lib.js";
import type * as liveShares from "../liveShares.js";
import type * as receipts from "../receipts.js";
import type * as roundInvites from "../roundInvites.js";
import type * as rounds from "../rounds.js";
import type * as seed from "../seed.js";
import type * as seedPreview from "../seedPreview.js";
import type * as settings from "../settings.js";
import type * as shots from "../shots.js";
import type * as suggestionPhotos from "../suggestionPhotos.js";
import type * as userData from "../userData.js";
import type * as validators from "../validators.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  accountPortal: typeof accountPortal;
  "catalog/index": typeof catalog_index;
  clubs: typeof clubs;
  competitions: typeof competitions;
  courseCatalog: typeof courseCatalog;
  courses: typeof courses;
  crons: typeof crons;
  http: typeof http;
  jobFailures: typeof jobFailures;
  lib: typeof lib;
  liveShares: typeof liveShares;
  receipts: typeof receipts;
  roundInvites: typeof roundInvites;
  rounds: typeof rounds;
  seed: typeof seed;
  seedPreview: typeof seedPreview;
  settings: typeof settings;
  shots: typeof shots;
  suggestionPhotos: typeof suggestionPhotos;
  userData: typeof userData;
  validators: typeof validators;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
