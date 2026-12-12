/**
 * SAP Gateway specifics: CSRF token handling.
 *
 * SAP Gateway rejects modifying requests (POST, PUT, PATCH, MERGE, DELETE,
 * `$batch`) that do not carry a valid `X-CSRF-Token`. The token is obtained by
 * sending `X-CSRF-Token: Fetch` on a safe request and is bound to the session
 * cookies, so in Node.js combine this with a cookie-aware client
 * (`HttpClient.withCookiesRef`). Browsers keep cookies automatically.
 *
 * @example
 * ```ts
 * import { Config, Sap } from "@odata-effect/odata-effect"
 * import * as FetchHttpClient from "effect/http/FetchHttpClient"
 * import * as Layer from "effect/Layer"
 *
 * const ODataLive = Sap.layerCsrfProtection.pipe(
 *   Layer.provideMerge(FetchHttpClient.layer),
 *   Layer.provideMerge(Layer.succeed(Config.ODataClientConfig, {
 *     baseUrl: "https://my-sap-host",
 *     servicePath: "/sap/opu/odata/sap/MY_SRV/",
 *     sapClient: "100"
 *   }))
 * )
 * ```
 *
 * @since 1.4.0
 */
import * as Effect from "effect/Effect"
import { HttpClient, HttpClientRequest, type HttpClientResponse } from "effect/http"
import * as Layer from "effect/Layer"
import { ODataClientConfig } from "./Config.js"
import { serviceRootUrl } from "./internal/client.js"

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

/**
 * Options for CSRF protection.
 *
 * @since 1.4.0
 * @category models
 */
export interface CsrfOptions {
  /** URL of a resource to fetch the token from, typically the service root. */
  readonly fetchUrl: string
}

const tokenRequired = (response: HttpClientResponse.HttpClientResponse): boolean =>
  response.status === 403 && response.headers["x-csrf-token"]?.toLowerCase() === "required"

/**
 * Wrap an `HttpClient` so that modifying requests carry an SAP CSRF token.
 *
 * The token is fetched lazily before the first modifying request, cached, and
 * refreshed once (with the request retried) when the server answers
 * `403` with `X-CSRF-Token: Required`. Requests that already set an
 * `X-CSRF-Token` header are sent unchanged.
 *
 * @since 1.4.0
 * @category combinators
 */
export const withCsrfProtection = (client: HttpClient.HttpClient, options: CsrfOptions): HttpClient.HttpClient => {
  let token: string | undefined

  const fetchToken = client.execute(
    HttpClientRequest.get(options.fetchUrl).pipe(
      HttpClientRequest.setHeader("X-CSRF-Token", "Fetch"),
      HttpClientRequest.setHeader("Accept", "application/json")
    )
  ).pipe(
    Effect.map((response) => {
      const fetched = response.headers["x-csrf-token"]
      token = fetched && fetched.toLowerCase() !== "required" ? fetched : undefined
      return token
    }),
    Effect.scoped
  )

  const send = (request: HttpClientRequest.HttpClientRequest, csrfToken: string | undefined) =>
    client.execute(csrfToken ? HttpClientRequest.setHeader(request, "X-CSRF-Token", csrfToken) : request)

  return HttpClient.transform(client, (effect, request) => {
    if (SAFE_METHODS.has(request.method) || request.headers["x-csrf-token"] !== undefined) {
      return effect
    }
    return Effect.gen(function*() {
      const current = token ?? (yield* fetchToken)
      const response = yield* send(request, current)
      if (!tokenRequired(response)) return response
      // Token expired or session changed: refresh once and retry.
      token = undefined
      return yield* send(request, yield* fetchToken)
    })
  })
}

/**
 * Layer that replaces the `HttpClient` with a CSRF-protected one, fetching
 * tokens from the configured service root (including `sap-client`).
 *
 * @since 1.4.0
 * @category layers
 */
export const layerCsrfProtection: Layer.Layer<HttpClient.HttpClient, never, HttpClient.HttpClient | ODataClientConfig> =
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function*() {
      const client = yield* HttpClient.HttpClient
      const config = yield* ODataClientConfig
      const root = serviceRootUrl(config)
      const fetchUrl = config.sapClient === undefined
        ? root
        : `${root}?sap-client=${encodeURIComponent(config.sapClient)}`
      return withCsrfProtection(client, { fetchUrl })
    })
  )
