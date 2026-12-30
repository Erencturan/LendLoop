/* eslint-disable */
/**
 * Generated `api` utility.
 * Regenerated automatically when running `npx convex dev`.
 */
import type * as http from "../http.js";
import type * as n8n from "../n8n.js";
import type * as requests from "../requests.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import { anyApi, componentsGeneric } from "convex/server";

const fullApi: ApiFromModules<{
  http: typeof http;
  n8n: typeof n8n;
  requests: typeof requests;
  tools: typeof tools;
  users: typeof users;
}> = anyApi as any;

export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
export declare const components: ReturnType<typeof componentsGeneric>;
