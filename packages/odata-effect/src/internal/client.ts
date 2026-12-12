import * as Effect from "effect/Effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http"
import type * as Schema from "effect/Schema"
import type { ODataClientConfigService } from "../Config.js"
import { ParseError } from "../Errors.js"

/** @internal */
export type ODataVersion = "V2" | "V4"

const ABSOLUTE_URL = /^[a-z][a-z\d+\-.]*:\/\//i

/** @internal */
export const isAbsoluteUrl = (url: string): boolean => ABSOLUTE_URL.test(url)

/**
 * Normalize the service path so that it always starts and ends with a single "/".
 *
 * @internal
 */
export const normalizeServicePath = (servicePath: string): string => {
  const trimmed = servicePath.replace(/^\/+|\/+$/g, "")
  return trimmed === "" ? "/" : `/${trimmed}/`
}

/**
 * The service root URL, always ending in "/" (e.g. `https://host/sap/opu/odata/sap/SRV/`).
 *
 * @internal
 */
export const serviceRootUrl = (config: Pick<ODataClientConfigService, "baseUrl" | "servicePath">): string =>
  `${config.baseUrl.replace(/\/+$/, "")}${normalizeServicePath(config.servicePath)}`

/**
 * Join a path relative to the service root onto the service root URL.
 * Absolute URLs (e.g. `__next` / `@odata.nextLink` links) are returned unchanged.
 *
 * @internal
 */
export const resolveServiceUrl = (
  config: Pick<ODataClientConfigService, "baseUrl" | "servicePath">,
  path: string
): string => isAbsoluteUrl(path) ? path : `${serviceRootUrl(config)}${path.replace(/^\/+/, "")}`

/**
 * Configure the HTTP client for OData requests: resolve URLs against the
 * service root, reject non-2xx responses, and add the standard headers and
 * the optional `sap-client` parameter.
 *
 * @internal
 */
export const makeODataHttpClient = (
  config: ODataClientConfigService,
  httpClient: HttpClient.HttpClient,
  version: ODataVersion
): HttpClient.HttpClient =>
  httpClient.pipe(
    HttpClient.filterStatusOk,
    HttpClient.mapRequest((request) => {
      let result = HttpClientRequest.setUrl(request, resolveServiceUrl(config, request.url))
      if (!request.headers["accept"]) {
        result = HttpClientRequest.setHeader(result, "Accept", "application/json")
      }
      if (version === "V4") {
        result = HttpClientRequest.setHeader(result, "OData-Version", "4.0")
      }
      if (config.sapClient !== undefined && !result.url.includes("sap-client=")) {
        result = HttpClientRequest.setUrlParam(result, "sap-client", config.sapClient)
      }
      return result
    })
  )

/** @internal */
export type WriteMethod = "POST" | "PUT" | "PATCH" | "DELETE" | "MERGE"

/**
 * Create a request with the given method, tunneling it through POST with an
 * `X-HTTP-Method` header when `config.useTunneling` is set. `MERGE` (OData V2)
 * is always tunneled because it is not a standard HTTP method.
 *
 * @internal
 */
export const makeWriteRequest = (
  config: Pick<ODataClientConfigService, "useTunneling">,
  method: WriteMethod,
  path: string
): HttpClientRequest.HttpClientRequest => {
  if (method === "POST") return HttpClientRequest.post(path)
  if (method === "MERGE" || config.useTunneling) {
    return HttpClientRequest.post(path).pipe(HttpClientRequest.setHeader("X-HTTP-Method", method))
  }
  switch (method) {
    case "PUT":
      return HttpClientRequest.put(path)
    case "PATCH":
      return HttpClientRequest.patch(path)
    case "DELETE":
      return HttpClientRequest.delete(path)
  }
}

/**
 * Concurrency-control options shared by V2 and V4 writes.
 *
 * @internal
 */
export interface IfMatchOptions {
  readonly etag?: string | undefined
  readonly forceUpdate?: boolean | undefined
}

/** @internal */
export const applyIfMatch = (
  request: HttpClientRequest.HttpClientRequest,
  options?: IfMatchOptions
): HttpClientRequest.HttpClientRequest =>
  options?.forceUpdate
    ? HttpClientRequest.setHeader(request, "If-Match", "*")
    : options?.etag
    ? HttpClientRequest.setHeader(request, "If-Match", options.etag)
    : request

/**
 * Decode a JSON response body, mapping decoding failures to `ParseError`.
 *
 * @internal
 */
export const decodeJsonBody = <A, I, R>(
  response: HttpClientResponse.HttpClientResponse,
  schema: Schema.Codec<A, I, R>,
  message: string
): Effect.Effect<A, ParseError, R> =>
  HttpClientResponse.schemaBodyJson(schema)(response).pipe(
    Effect.mapError((cause) => new ParseError({ message, cause }))
  )

/**
 * Turn an absolute link returned by the service (V2 `__deferred.uri`, `__next`,
 * V4 `@odata.nextLink`) into a path relative to the configured service root.
 *
 * The match is done on the service path, not the host, so links that carry an
 * internal host name (common behind reverse proxies) still resolve against the
 * configured base URL. Links that do not contain the service path are returned
 * unchanged and requested as-is.
 *
 * @internal
 */
export const toServiceRelativePath = (
  uri: string,
  config: Pick<ODataClientConfigService, "baseUrl" | "servicePath">
): string => {
  const root = serviceRootUrl(config)
  if (uri.startsWith(root)) return uri.slice(root.length)
  const servicePath = normalizeServicePath(config.servicePath)
  let pathAndQuery = uri
  if (isAbsoluteUrl(uri)) {
    try {
      const parsed = new URL(uri)
      pathAndQuery = `${parsed.pathname}${parsed.search}`
    } catch {
      return uri
    }
  }
  if (pathAndQuery.startsWith(servicePath)) return pathAndQuery.slice(servicePath.length)
  const withoutTrailingSlash = servicePath.slice(0, -1)
  if (servicePath !== "/" && pathAndQuery.startsWith(withoutTrailingSlash + "?")) {
    return pathAndQuery.slice(withoutTrailingSlash.length)
  }
  return isAbsoluteUrl(uri) ? uri : pathAndQuery.replace(/^\/+/, "")
}
