/**
 * OData V2 client module.
 *
 * This module provides everything needed for OData V2 operations:
 * - Configuration context tag
 * - Response schemas for parsing OData responses
 * - Query options types
 * - Tree-shakable operation functions (get, post, patch, del)
 * - Utility functions for path building
 *
 * @example
 * ```ts
 * // Namespace import - nice autocomplete, tree-shakable
 * import { OData } from "@odata-effect/odata-effect"
 * const entity = yield* OData.get("Products('123')", ProductSchema)
 * const items = yield* OData.getCollection("Products", ProductSchema)
 *
 * // Direct import - maximum tree-shaking
 * import { get, ODataClientConfig } from "@odata-effect/odata-effect/OData"
 * const entity = yield* get("Products('123')", ProductSchema)
 * ```
 *
 * @since 1.0.0
 */
import * as Effect from "effect/Effect"
import type { HttpBody, HttpClientError } from "effect/http"
import { HttpClient, HttpClientRequest } from "effect/http"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import { ODataClientConfig } from "./Config.js"
import type { InvalidLiteralError, ODataError, ParseError, SapError } from "./Errors.js"
import { catchODataError } from "./Errors.js"
import {
  applyIfMatch,
  decodeJsonBody,
  makeODataHttpClient,
  makeWriteRequest,
  toServiceRelativePath,
  type WriteMethod
} from "./internal/client.js"
import { type EntityKey, type EntityKeyOptions, formatEntityKey } from "./ODataUrlFormat.js"

// Re-export config for backward compatibility
export { ODataClientConfig, type ODataClientConfigService } from "./Config.js"

// ============================================================================
// Response Schemas
// ============================================================================

const optionalNullable = <S extends Schema.Top>(schema: S) => Schema.optional(Schema.NullOr(schema))

/**
 * OData response wrapper for single entities.
 * Handles V2 format (`{ d: Entity }`) and V3/V4 format (entity at root with odata.metadata).
 *
 * @since 1.0.0
 * @category schemas
 */
export const ODataSingleResponse = <A, I, R>(schema: Schema.Codec<A, I, R>) =>
  Schema.Union([
    // V2: { d: Entity }
    Schema.Struct({
      d: schema
    }),
    // V3/V4: Entity at root - extra fields like odata.metadata are allowed by default
    schema
  ])

/**
 * OData response wrapper for collections.
 * Handles V2 formats (`{ d: { results: [...] } }`, `{ d: [...] }`) and V3/V4 format (`{ value: [...] }`).
 *
 * @since 1.0.0
 * @category schemas
 */
export const ODataCollectionResponse = <A, I, R>(schema: Schema.Codec<A, I, R>) =>
  Schema.Union([
    // V2 Standard: { d: { results: [...] } }
    Schema.Struct({
      d: Schema.Struct({
        results: Schema.Array(schema)
      })
    }),
    // V2 Legacy: { d: [...] }
    Schema.Struct({
      d: Schema.Array(schema)
    }),
    // V3/V4: { value: [...] }
    Schema.Struct({
      value: Schema.Array(schema),
      "odata.metadata": optionalNullable(Schema.String)
    })
  ])

/**
 * OData collection response with pagination metadata.
 * Handles V2 formats and V3/V4 format with pagination.
 *
 * @since 1.0.0
 * @category schemas
 */
export const ODataCollectionResponseWithMeta = <A, I, R>(schema: Schema.Codec<A, I, R>) =>
  Schema.Union([
    // V2 Standard: { d: { results: [...], __count?, __next? } }
    Schema.Struct({
      d: Schema.Struct({
        results: Schema.Array(schema),
        __count: optionalNullable(Schema.String),
        __next: optionalNullable(Schema.String)
      })
    }),
    // V2 Legacy: { d: [...] }
    Schema.Struct({
      d: Schema.Array(schema)
    }),
    // V3/V4: { value: [...], odata.count?, odata.nextLink? }
    Schema.Struct({
      value: Schema.Array(schema),
      "odata.metadata": optionalNullable(Schema.String),
      "odata.count": optionalNullable(Schema.Union([Schema.String, Schema.Number])),
      "odata.nextLink": optionalNullable(Schema.String)
    })
  ])

/**
 * OData V2 entity metadata embedded in responses.
 *
 * @since 1.0.0
 * @category schemas
 */
export const EntityMetadata = Schema.Struct({
  uri: Schema.String,
  type: optionalNullable(Schema.String),
  etag: optionalNullable(Schema.String),
  id: optionalNullable(Schema.String)
})

/**
 * Type for entity metadata.
 *
 * @since 1.0.0
 * @category models
 */
export type EntityMetadata = typeof EntityMetadata.Type

/**
 * OData V2 media entity metadata for binary content.
 *
 * @since 1.0.0
 * @category schemas
 */
export const MediaMetadata = Schema.Struct({
  uri: Schema.String,
  type: optionalNullable(Schema.String),
  etag: optionalNullable(Schema.String),
  media_src: Schema.String,
  media_etag: optionalNullable(Schema.String),
  edit_media: optionalNullable(Schema.String),
  content_type: optionalNullable(Schema.String)
})

/**
 * Type for media metadata.
 *
 * @since 1.0.0
 * @category models
 */
export type MediaMetadata = typeof MediaMetadata.Type

/**
 * OData V2 deferred content for lazy-loaded navigation properties.
 *
 * @since 1.0.0
 * @category schemas
 */
export const DeferredContent = Schema.Struct({
  __deferred: Schema.Struct({
    uri: Schema.String
  })
})

/**
 * Type for deferred content.
 *
 * @since 1.0.0
 * @category models
 */
export type DeferredContent = typeof DeferredContent.Type

/**
 * OData V2 value response wrapper for single property access.
 *
 * @since 1.0.0
 * @category schemas
 */
export const ODataValueResponse = <A, I, R>(propertyName: string, schema: Schema.Codec<A, I, R>) =>
  Schema.Struct({
    d: Schema.Struct({
      [propertyName]: schema
    })
  })

// ============================================================================
// Query Options & Request Options
// ============================================================================

/**
 * Result of a paged collection query including metadata.
 *
 * @since 1.0.0
 * @category models
 */
export interface PagedResult<A> {
  readonly results: ReadonlyArray<A>
  readonly count: number | undefined
  readonly nextLink: string | undefined
}

/**
 * OData query options for filtering, selecting, and expanding data.
 *
 * @since 1.0.0
 * @category models
 */
export interface ODataQueryOptions {
  readonly $filter?: string
  readonly $select?: string
  readonly $expand?: string
  readonly $orderby?: string
  readonly $top?: number
  readonly $skip?: number
  /** V2 has no `$count` query option; `true` is sent as `$inlinecount=allpages`. */
  readonly $count?: boolean
  readonly $inlinecount?: "allpages" | "none"
}

/**
 * Request options for operations that support concurrency control.
 *
 * @since 1.0.0
 * @category models
 */
export interface ODataRequestOptions {
  /** ETag value for If-Match header (optimistic concurrency) */
  readonly etag?: string | undefined
  /** Set to true to use If-Match: * (force update/delete) */
  readonly forceUpdate?: boolean | undefined
}

// Constants
// ============================================================================

/**
 * Default headers for OData V2 JSON requests.
 *
 * @since 1.0.0
 * @category constants
 */
export const DEFAULT_HEADERS = {
  Accept: "application/json",
  "Content-Type": "application/json"
} as const

/**
 * Headers for OData V2 MERGE operations (used for PATCH semantics).
 * OData V2 doesn't support native PATCH, so we use POST with X-HTTP-Method: MERGE.
 *
 * @since 1.0.0
 * @category constants
 */
export const MERGE_HEADERS = {
  "X-HTTP-Method": "MERGE"
} as const

// ============================================================================
// Utilities
// ============================================================================

/**
 * Builds an entity path with the given key.
 *
 * Pass `keyTypes` for key properties whose EDM type cannot be inferred from
 * the JavaScript value (e.g. `{ ID: "Edm.Guid" }` → `Products(guid'…')`).
 *
 * @since 1.0.0
 * @category utils
 */
export const buildEntityPath = (
  entitySet: string,
  id: EntityKey,
  options?: Omit<EntityKeyOptions, "version">
): string => `${entitySet}(${formatEntityKey(id, { ...options, version: "V2" })})`

/**
 * Extract the path relative to the service root from a link returned by the
 * service (deferred navigation URIs, `__next` links).
 *
 * The service path is matched regardless of the host, so links that carry an
 * internal host name (common behind reverse proxies) still resolve against the
 * configured base URL. Links that do not contain the service path are returned
 * unchanged.
 *
 * @since 1.0.0
 * @category utils
 */
export const extractRelativePath = (
  absoluteUri: string,
  baseUrl: string,
  servicePath: string
): string => toServiceRelativePath(absoluteUri, { baseUrl, servicePath })

// ============================================================================
// Internal Helpers
// ============================================================================

const buildQueryString = (options?: ODataQueryOptions): string => {
  if (!options) return ""
  const params: Array<string> = []
  if (options.$filter) params.push(`$filter=${encodeURIComponent(options.$filter)}`)
  if (options.$select) params.push(`$select=${encodeURIComponent(options.$select)}`)
  if (options.$expand) params.push(`$expand=${encodeURIComponent(options.$expand)}`)
  if (options.$orderby) params.push(`$orderby=${encodeURIComponent(options.$orderby)}`)
  if (options.$top !== undefined) params.push(`$top=${options.$top}`)
  if (options.$skip !== undefined) params.push(`$skip=${options.$skip}`)
  const inlinecount = options.$inlinecount ?? (options.$count ? "allpages" : undefined)
  if (inlinecount) params.push(`$inlinecount=${inlinecount}`)
  return params.length > 0 ? `?${params.join("&")}` : ""
}

const handleError = catchODataError("OData request failed")

type ReadError = HttpClientError.HttpClientError | ParseError | SapError | ODataError

const unwrapSingle = <A>(data: { readonly d: A } | A): A =>
  data !== null && typeof data === "object" && "d" in data ? (data as { readonly d: A }).d : data as A

const unwrapCollection = <A>(
  data: { readonly d: { readonly results: ReadonlyArray<A> } } | { readonly d: ReadonlyArray<A> } | {
    readonly value: ReadonlyArray<A>
  }
): ReadonlyArray<A> => {
  if ("value" in data) return data.value
  return Array.isArray(data.d) ? data.d : (data.d as { readonly results: ReadonlyArray<A> }).results
}

const execute = <A, I, R>(
  request: HttpClientRequest.HttpClientRequest,
  schema: Schema.Codec<A, I, R>,
  parseMessage: string
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Effect.gen(function*() {
    const config = yield* ODataClientConfig
    const client = makeODataHttpClient(config, yield* HttpClient.HttpClient, "V2")
    const response = yield* client.execute(request)
    return yield* decodeJsonBody(response, schema, parseMessage)
  }).pipe(Effect.scoped, handleError)

const executeVoid = <E>(
  request: Effect.Effect<HttpClientRequest.HttpClientRequest, E, ODataClientConfig>
): Effect.Effect<
  void,
  HttpClientError.HttpClientError | E | SapError | ODataError,
  ODataClientConfig | HttpClient.HttpClient
> =>
  Effect.gen(function*() {
    const config = yield* ODataClientConfig
    const client = makeODataHttpClient(config, yield* HttpClient.HttpClient, "V2")
    yield* client.execute(yield* request)
  }).pipe(Effect.scoped, handleError)

const toPagedResult = <A>(
  data:
    | {
      readonly d: {
        readonly results: ReadonlyArray<A>
        readonly __count?: string | null | undefined
        readonly __next?: string | null | undefined
      }
    }
    | { readonly d: ReadonlyArray<A> }
    | {
      readonly value: ReadonlyArray<A>
      readonly "odata.count"?: string | number | null | undefined
      readonly "odata.nextLink"?: string | null | undefined
    }
): PagedResult<A> => {
  const parseCount = (count: string | number | null | undefined): number | undefined => {
    if (count === undefined || count === null) return undefined
    const n = typeof count === "number" ? count : parseInt(count, 10)
    return Number.isNaN(n) ? undefined : n
  }
  if ("value" in data) {
    return {
      results: data.value,
      count: parseCount(data["odata.count"]),
      nextLink: data["odata.nextLink"] ?? undefined
    }
  }
  if (Array.isArray(data.d)) {
    // Legacy format - no pagination metadata available
    return { results: data.d, count: undefined, nextLink: undefined }
  }
  const d = data.d as {
    readonly results: ReadonlyArray<A>
    readonly __count?: string | null
    readonly __next?: string | null
  }
  return { results: d.results, count: parseCount(d.__count), nextLink: d.__next ?? undefined }
}

// ============================================================================
// Standalone Tree-Shakable Functions
// ============================================================================

/**
 * Fetch a single entity by path.
 *
 * @since 1.0.0
 * @category operations
 * @example
 * ```ts
 * import { get } from "@odata-effect/odata-effect/OData"
 *
 * const entity = yield* get("Products('123')", ProductSchema)
 * ```
 */
export const get = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataQueryOptions
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(`${path}${buildQueryString(options)}`),
    ODataSingleResponse(schema),
    "Failed to parse OData response body"
  ).pipe(Effect.map(unwrapSingle))

/**
 * Fetch a collection of entities (the first page only; see `streamCollection`
 * to follow server-driven paging).
 *
 * @since 1.0.0
 * @category operations
 */
export const getCollection = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataQueryOptions
): Effect.Effect<ReadonlyArray<A>, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(`${path}${buildQueryString(options)}`),
    ODataCollectionResponse(schema),
    "Failed to parse OData collection response body"
  ).pipe(Effect.map(unwrapCollection))

/**
 * Fetch a collection with pagination metadata (`count`, `nextLink`).
 *
 * @since 1.0.0
 * @category operations
 */
export const getCollectionPaged = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataQueryOptions
): Effect.Effect<PagedResult<A>, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(`${path}${buildQueryString(options)}`),
    ODataCollectionResponseWithMeta(schema),
    "Failed to parse OData paged response body"
  ).pipe(Effect.map(toPagedResult))

/**
 * Fetch the page a `nextLink` (V2 `__next`) points to.
 *
 * The link may be absolute; it is resolved against the configured service root
 * so that internal host names in server-generated links are not followed.
 *
 * @since 1.4.0
 * @category operations
 */
export const getNextPage = <A, I, R>(
  nextLink: string,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<PagedResult<A>, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Effect.flatMap(Effect.service(ODataClientConfig), (config) =>
    execute(
      HttpClientRequest.get(toServiceRelativePath(nextLink, config)),
      ODataCollectionResponseWithMeta(schema),
      "Failed to parse OData paged response body"
    ).pipe(Effect.map(toPagedResult)))

/**
 * Stream every entity of a collection, following server-driven paging
 * (`__next` links) until the last page.
 *
 * @since 1.4.0
 * @category operations
 * @example
 * ```ts
 * import { OData } from "@odata-effect/odata-effect"
 * import * as Stream from "effect/Stream"
 *
 * const all = yield* OData.streamCollection("Products", ProductSchema).pipe(Stream.runCollect) // Array<Product>
 * ```
 */
export const streamCollection = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataQueryOptions
): Stream.Stream<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Stream.paginate(
    Option.none<string>(),
    (nextLink) =>
      Effect.map(
        Option.isSome(nextLink) ? getNextPage(nextLink.value, schema) : getCollectionPaged(path, schema, options),
        (page) => [page.results, page.nextLink ? Option.some(Option.some(page.nextLink)) : Option.none()] as const
      )
  )

/**
 * Fetch a single property value.
 *
 * @since 1.0.0
 * @category operations
 */
export const getValue = <A, I, R>(
  path: string,
  propertyName: string,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(path),
    ODataValueResponse(propertyName, schema),
    "Failed to parse OData value response body"
  ).pipe(Effect.map((data) => (data.d as Record<string, A>)[propertyName]))

/**
 * Fetch a complex property.
 *
 * @since 1.0.0
 * @category operations
 */
export const getComplex = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(path),
    ODataSingleResponse(schema),
    "Failed to parse OData complex response body"
  ).pipe(Effect.map(unwrapSingle))

/**
 * Expand a deferred navigation property.
 *
 * @since 1.0.0
 * @category operations
 */
export const expandDeferred = <A, I, R>(
  deferred: { readonly __deferred: { readonly uri: string } },
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Effect.flatMap(Effect.service(ODataClientConfig), (config) =>
    execute(
      HttpClientRequest.get(toServiceRelativePath(deferred.__deferred.uri, config)),
      ODataSingleResponse(schema),
      "Failed to parse deferred OData response body"
    ).pipe(Effect.map(unwrapSingle)))

/**
 * Expand a deferred navigation property collection.
 *
 * @since 1.0.0
 * @category operations
 */
export const expandDeferredCollection = <A, I, R>(
  deferred: { readonly __deferred: { readonly uri: string } },
  schema: Schema.Codec<A, I, R>
): Effect.Effect<ReadonlyArray<A>, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Effect.flatMap(Effect.service(ODataClientConfig), (config) =>
    execute(
      HttpClientRequest.get(toServiceRelativePath(deferred.__deferred.uri, config)),
      ODataCollectionResponse(schema),
      "Failed to parse deferred OData collection response body"
    ).pipe(Effect.map(unwrapCollection)))

/**
 * Create a new entity.
 *
 * @since 1.0.0
 * @category operations
 */
export const post = <A, I, R, B, BI>(
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  responseSchema: Schema.Codec<A, I, R>
): Effect.Effect<
  A,
  HttpClientError.HttpClientError | HttpBody.HttpBodyError | ParseError | SapError | ODataError,
  R | ODataClientConfig | HttpClient.HttpClient
> =>
  Effect.gen(function*() {
    const config = yield* ODataClientConfig
    const client = makeODataHttpClient(config, yield* HttpClient.HttpClient, "V2")
    const request = yield* HttpClientRequest.schemaBodyJson(bodySchema)(HttpClientRequest.post(path), body)
    const response = yield* client.execute(request)
    const data = yield* decodeJsonBody(
      response,
      ODataSingleResponse(responseSchema),
      "Failed to parse OData create response body"
    )
    return unwrapSingle(data)
  }).pipe(Effect.scoped, handleError)

const write = <B, BI>(
  method: WriteMethod,
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  requestOptions?: ODataRequestOptions
) =>
  executeVoid(
    Effect.flatMap(Effect.service(ODataClientConfig), (config) =>
      HttpClientRequest.schemaBodyJson(bodySchema)(
        applyIfMatch(makeWriteRequest(config, method, path), requestOptions),
        body
      ))
  )

/**
 * Partially update an entity (MERGE semantics).
 *
 * OData V2 has no PATCH; the request is sent as `POST` with
 * `X-HTTP-Method: MERGE`.
 *
 * @since 1.0.0
 * @category operations
 */
export const patch = <B, BI>(
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  requestOptions?: ODataRequestOptions
): Effect.Effect<
  void,
  HttpClientError.HttpClientError | HttpBody.HttpBodyError | SapError | ODataError,
  ODataClientConfig | HttpClient.HttpClient
> => write("MERGE", path, body, bodySchema, requestOptions)

/**
 * Replace an entity (PUT). Tunneled through POST when `useTunneling` is set.
 *
 * @since 1.4.0
 * @category operations
 */
export const put = <B, BI>(
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  requestOptions?: ODataRequestOptions
): Effect.Effect<
  void,
  HttpClientError.HttpClientError | HttpBody.HttpBodyError | SapError | ODataError,
  ODataClientConfig | HttpClient.HttpClient
> => write("PUT", path, body, bodySchema, requestOptions)

/**
 * Delete an entity. Tunneled through POST when `useTunneling` is set.
 *
 * @since 1.0.0
 * @category operations
 */
export const del = (
  path: string,
  requestOptions?: ODataRequestOptions
): Effect.Effect<
  void,
  HttpClientError.HttpClientError | SapError | ODataError,
  ODataClientConfig | HttpClient.HttpClient
> =>
  executeVoid(
    Effect.map(Effect.service(ODataClientConfig), (config) =>
      applyIfMatch(makeWriteRequest(config, "DELETE", path), requestOptions))
  )

// Alias for nice naming
export { del as delete }

// ============================================================================
// Type Aliases for Declaration Portability
// ============================================================================

/**
 * Combined error type for OData read operations.
 *
 * @since 1.0.0
 * @category types
 */
export type ODataClientError = HttpClientError.HttpClientError | ParseError | SapError | ODataError

/**
 * Errors raised while serializing request values (keys, parameters).
 *
 * @since 1.4.0
 * @category types
 */
export type ODataRequestError = InvalidLiteralError

/**
 * Combined dependencies for OData operations.
 *
 * @since 1.0.0
 * @category types
 */
export type ODataClientDependencies = ODataClientConfig | HttpClient.HttpClient
