/**
 * OData V4 client module.
 *
 * This module provides everything needed for OData V4 operations:
 * - Configuration context tag
 * - Response schemas for parsing OData responses
 * - Query options types
 * - Tree-shakable operation functions (get, post, patch, put, del)
 * - Utility functions for path building
 *
 * OData V4 uses different response formats than V2:
 * - Single entity: entity object with @odata.* annotations
 * - Collection: { value: [...], @odata.count?, @odata.nextLink? }
 * - Value: { value: T } or raw T for $value
 *
 * @example
 * ```ts
 * // Namespace import - nice autocomplete, tree-shakable
 * import { ODataV4 } from "@odata-effect/odata-effect"
 * const entity = yield* ODataV4.get("Products(123)", ProductSchema)
 * const items = yield* ODataV4.getCollection("Products", ProductSchema)
 *
 * // Direct import - maximum tree-shaking
 * import { get, ODataClientConfig } from "@odata-effect/odata-effect/ODataV4"
 * const entity = yield* get("Products(123)", ProductSchema)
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
import type { ODataError, ParseError } from "./Errors.js"
import { catchODataV4Error } from "./Errors.js"
import {
  applyIfMatch,
  decodeJsonBody,
  makeODataHttpClient,
  makeWriteRequest,
  toServiceRelativePath
} from "./internal/client.js"
import { type EntityKey, type EntityKeyOptions, formatEntityKey } from "./ODataUrlFormat.js"

// Re-export config - V4 uses the same unified config as V2
export { ODataClientConfig, type ODataClientConfigService } from "./Config.js"

// ============================================================================
// Response Schemas
// ============================================================================

const optionalNullable = <S extends Schema.Top>(schema: S) => Schema.optional(Schema.NullOr(schema))

/**
 * OData V4 annotations that can appear in responses.
 *
 * @since 1.0.0
 * @category schemas
 */
export const ODataV4Annotations = Schema.Struct({
  "@odata.context": optionalNullable(Schema.String),
  "@odata.type": optionalNullable(Schema.String),
  "@odata.etag": optionalNullable(Schema.String),
  "@odata.id": optionalNullable(Schema.String),
  "@odata.editLink": optionalNullable(Schema.String),
  "@odata.readLink": optionalNullable(Schema.String),
  "@odata.metadataEtag": optionalNullable(Schema.String)
})

/**
 * Type for V4 annotations.
 *
 * @since 1.0.0
 * @category models
 */
export type ODataV4Annotations = typeof ODataV4Annotations.Type

/**
 * OData V4 collection response wrapper.
 *
 * @since 1.0.0
 * @category schemas
 */
export const ODataV4CollectionResponse = <A, I, R>(schema: Schema.Codec<A, I, R>) =>
  Schema.Struct({
    "@odata.context": optionalNullable(Schema.String),
    "@odata.count": optionalNullable(Schema.Union([Schema.Number, Schema.String])),
    "@odata.nextLink": optionalNullable(Schema.String),
    value: Schema.Array(schema)
  })

/**
 * OData V4 single value response (for property access).
 *
 * @since 1.0.0
 * @category schemas
 */
export const ODataV4ValueResponse = <A, I, R>(schema: Schema.Codec<A, I, R>) =>
  Schema.Struct({
    "@odata.context": optionalNullable(Schema.String),
    value: schema
  })

// ============================================================================
// Query Options & Request Options
// ============================================================================

/**
 * Result of a V4 paged collection query.
 *
 * @since 1.0.0
 * @category models
 */
export interface PagedResultV4<A> {
  readonly value: ReadonlyArray<A>
  readonly count: number | undefined
  readonly nextLink: string | undefined
  readonly context: string | undefined
}

/**
 * OData V4 query options.
 *
 * @since 1.0.0
 * @category models
 */
export interface ODataV4QueryOptions {
  readonly $filter?: string
  readonly $select?: string
  readonly $expand?: string
  readonly $orderby?: string
  readonly $top?: number
  readonly $skip?: number
  /** V4 uses $count=true to include count in response */
  readonly $count?: boolean
  /** Search expression (V4 only) */
  readonly $search?: string
  /** Compute expression (V4 only) */
  readonly $compute?: string
  /** Apply aggregation (V4 only) */
  readonly $apply?: string
}

/**
 * Request options for V4 operations with concurrency control.
 *
 * @since 1.0.0
 * @category models
 */
export interface ODataV4RequestOptions {
  /** ETag value for If-Match header */
  readonly etag?: string | undefined
  /** Use If-Match: * to force update/delete */
  readonly forceUpdate?: boolean | undefined
  /** Prefer header options */
  readonly prefer?: {
    /** Return representation after POST/PATCH (`return=…`) */
    readonly return?: "representation" | "minimal" | undefined
    /** Max page size hint (`odata.maxpagesize=…`) */
    readonly maxPageSize?: number | undefined
    /** Request change tracking (`odata.track-changes`) */
    readonly trackChanges?: boolean | undefined
    /**
     * @deprecated Has no effect: there is no `Prefer` preference for counts.
     * Use the `$count: true` query option instead.
     */
    readonly includeCount?: boolean | undefined
  } | undefined
}

// ============================================================================
// Utilities
// ============================================================================

/**
 * Builds an entity path with the given key for V4.
 *
 * Pass `keyTypes` for key properties whose EDM type cannot be inferred from
 * the JavaScript value (e.g. `{ ID: "Edm.Guid" }` → `Products(0b6a…)`).
 *
 * @since 1.0.0
 * @category utils
 */
export const buildEntityPathV4 = (
  entitySet: string,
  id: EntityKey,
  options?: Omit<EntityKeyOptions, "version">
): string => `${entitySet}(${formatEntityKey(id, { ...options, version: "V4" })})`

// ============================================================================
// Internal Helpers
// ============================================================================

const buildQueryString = (options?: ODataV4QueryOptions): string => {
  if (!options) return ""
  const params: Array<string> = []
  if (options.$filter) params.push(`$filter=${encodeURIComponent(options.$filter)}`)
  if (options.$select) params.push(`$select=${encodeURIComponent(options.$select)}`)
  if (options.$expand) params.push(`$expand=${encodeURIComponent(options.$expand)}`)
  if (options.$orderby) params.push(`$orderby=${encodeURIComponent(options.$orderby)}`)
  if (options.$top !== undefined) params.push(`$top=${options.$top}`)
  if (options.$skip !== undefined) params.push(`$skip=${options.$skip}`)
  if (options.$count) params.push(`$count=true`)
  if (options.$search) params.push(`$search=${encodeURIComponent(options.$search)}`)
  if (options.$compute) params.push(`$compute=${encodeURIComponent(options.$compute)}`)
  if (options.$apply) params.push(`$apply=${encodeURIComponent(options.$apply)}`)
  return params.length > 0 ? `?${params.join("&")}` : ""
}

/**
 * Build the `Prefer` header value.
 *
 * @since 1.4.0
 * @category utils
 */
export const buildPreferHeader = (prefer?: ODataV4RequestOptions["prefer"]): string | undefined => {
  if (!prefer) return undefined
  const parts: Array<string> = []
  if (prefer.return) parts.push(`return=${prefer.return}`)
  if (prefer.maxPageSize !== undefined) parts.push(`odata.maxpagesize=${prefer.maxPageSize}`)
  if (prefer.trackChanges) parts.push("odata.track-changes")
  return parts.length > 0 ? parts.join(", ") : undefined
}

const applyRequestOptions = (
  request: HttpClientRequest.HttpClientRequest,
  options?: ODataV4RequestOptions
): HttpClientRequest.HttpClientRequest => {
  const result = applyIfMatch(request, options)
  const prefer = buildPreferHeader(options?.prefer)
  return prefer ? HttpClientRequest.setHeader(result, "Prefer", prefer) : result
}

const handleError = catchODataV4Error("OData V4 request failed")

type ReadError = HttpClientError.HttpClientError | ParseError | ODataError

const execute = <A, I, R>(
  request: HttpClientRequest.HttpClientRequest,
  schema: Schema.Codec<A, I, R>,
  parseMessage: string
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Effect.gen(function*() {
    const config = yield* ODataClientConfig
    const client = makeODataHttpClient(config, yield* HttpClient.HttpClient, "V4")
    const response = yield* client.execute(request)
    return yield* decodeJsonBody(response, schema, parseMessage)
  }).pipe(Effect.scoped, handleError)

const executeVoid = <E>(
  request: Effect.Effect<HttpClientRequest.HttpClientRequest, E, ODataClientConfig>
): Effect.Effect<void, HttpClientError.HttpClientError | E | ODataError, ODataClientConfig | HttpClient.HttpClient> =>
  Effect.gen(function*() {
    const config = yield* ODataClientConfig
    const client = makeODataHttpClient(config, yield* HttpClient.HttpClient, "V4")
    yield* client.execute(yield* request)
  }).pipe(Effect.scoped, handleError)

const parseCount = (count: number | string | null | undefined): number | undefined => {
  if (count === undefined || count === null) return undefined
  const n = typeof count === "number" ? count : Number(count)
  return Number.isNaN(n) ? undefined : n
}

const toPagedResult = <A>(
  data: {
    readonly value: ReadonlyArray<A>
    readonly "@odata.count"?: number | string | null | undefined
    readonly "@odata.nextLink"?: string | null | undefined
    readonly "@odata.context"?: string | null | undefined
  }
): PagedResultV4<A> => ({
  value: data.value,
  count: parseCount(data["@odata.count"]),
  nextLink: data["@odata.nextLink"] ?? undefined,
  context: data["@odata.context"] ?? undefined
})

// ============================================================================
// Standalone Tree-Shakable Functions
// ============================================================================

/**
 * Fetch a single entity by path.
 * V4 returns the entity directly with optional @odata annotations.
 *
 * @since 1.0.0
 * @category operations
 */
export const get = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataV4QueryOptions
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(`${path}${buildQueryString(options)}`),
    schema,
    "Failed to parse OData V4 response body"
  )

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
  options?: ODataV4QueryOptions
): Effect.Effect<ReadonlyArray<A>, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(`${path}${buildQueryString(options)}`),
    ODataV4CollectionResponse(schema),
    "Failed to parse OData V4 collection response body"
  ).pipe(Effect.map((data) => data.value))

/**
 * Fetch a collection with pagination metadata.
 * Use $count=true in options to get the total count.
 *
 * @since 1.0.0
 * @category operations
 */
export const getCollectionPaged = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataV4QueryOptions
): Effect.Effect<PagedResultV4<A>, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(`${path}${buildQueryString(options)}`),
    ODataV4CollectionResponse(schema),
    "Failed to parse OData V4 paged response body"
  ).pipe(Effect.map(toPagedResult))

/**
 * Fetch the page an `@odata.nextLink` points to.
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
): Effect.Effect<PagedResultV4<A>, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Effect.flatMap(Effect.service(ODataClientConfig), (config) =>
    execute(
      HttpClientRequest.get(toServiceRelativePath(nextLink, config)),
      ODataV4CollectionResponse(schema),
      "Failed to parse OData V4 paged response body"
    ).pipe(Effect.map(toPagedResult)))

/**
 * Stream every entity of a collection, following `@odata.nextLink` until the
 * last page.
 *
 * @since 1.4.0
 * @category operations
 * @example
 * ```ts
 * import { ODataV4 } from "@odata-effect/odata-effect"
 * import * as Stream from "effect/Stream"
 *
 * const all = yield* ODataV4.streamCollection("People", PersonSchema).pipe(Stream.runCollect)
 * ```
 */
export const streamCollection = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataV4QueryOptions
): Stream.Stream<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  Stream.paginate(
    Option.none<string>(),
    (nextLink) =>
      Effect.map(
        Option.isSome(nextLink) ? getNextPage(nextLink.value, schema) : getCollectionPaged(path, schema, options),
        (page) => [page.value, page.nextLink ? Option.some(Option.some(page.nextLink)) : Option.none()] as const
      )
  )

/**
 * Fetch a single property value.
 * V4 returns { value: T }
 *
 * @since 1.0.0
 * @category operations
 */
export const getValue = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, ReadError, R | ODataClientConfig | HttpClient.HttpClient> =>
  execute(
    HttpClientRequest.get(path),
    ODataV4ValueResponse(schema),
    "Failed to parse OData V4 value response body"
  ).pipe(Effect.map((data) => data.value))

/**
 * Create a new entity.
 * V4 uses native POST and returns the created entity directly.
 *
 * @since 1.0.0
 * @category operations
 */
export const post = <A, I, R, B, BI>(
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  responseSchema: Schema.Codec<A, I, R>,
  requestOptions?: ODataV4RequestOptions
): Effect.Effect<
  A,
  HttpClientError.HttpClientError | HttpBody.HttpBodyError | ParseError | ODataError,
  R | ODataClientConfig | HttpClient.HttpClient
> =>
  Effect.gen(function*() {
    const config = yield* ODataClientConfig
    const client = makeODataHttpClient(config, yield* HttpClient.HttpClient, "V4")
    const request = yield* HttpClientRequest.schemaBodyJson(bodySchema)(
      applyRequestOptions(HttpClientRequest.post(path), requestOptions),
      body
    )
    const response = yield* client.execute(request)
    return yield* decodeJsonBody(response, responseSchema, "Failed to parse OData V4 create response body")
  }).pipe(Effect.scoped, handleError)

const write = <B, BI>(
  method: "PATCH" | "PUT",
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  requestOptions?: ODataV4RequestOptions
) =>
  executeVoid(
    Effect.flatMap(Effect.service(ODataClientConfig), (config) =>
      HttpClientRequest.schemaBodyJson(bodySchema)(
        applyRequestOptions(makeWriteRequest(config, method, path), requestOptions),
        body
      ))
  )

/**
 * Update an entity using PATCH. Tunneled through POST when `useTunneling` is set.
 *
 * @since 1.0.0
 * @category operations
 */
export const patch = <B, BI>(
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  requestOptions?: ODataV4RequestOptions
): Effect.Effect<
  void,
  HttpClientError.HttpClientError | HttpBody.HttpBodyError | ODataError,
  ODataClientConfig | HttpClient.HttpClient
> => write("PATCH", path, body, bodySchema, requestOptions)

/**
 * Replace an entity using PUT. Tunneled through POST when `useTunneling` is set.
 *
 * @since 1.0.0
 * @category operations
 */
export const put = <B, BI>(
  path: string,
  body: B,
  bodySchema: Schema.Codec<B, BI>,
  requestOptions?: ODataV4RequestOptions
): Effect.Effect<
  void,
  HttpClientError.HttpClientError | HttpBody.HttpBodyError | ODataError,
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
  requestOptions?: ODataV4RequestOptions
): Effect.Effect<
  void,
  HttpClientError.HttpClientError | ODataError,
  ODataClientConfig | HttpClient.HttpClient
> =>
  executeVoid(
    Effect.map(Effect.service(ODataClientConfig), (config) =>
      applyRequestOptions(makeWriteRequest(config, "DELETE", path), requestOptions))
  )

// Alias for nice naming
export { del as delete }

// ============================================================================
// Type Aliases for Declaration Portability
// ============================================================================

/**
 * Combined error type for OData V4 read operations.
 *
 * @since 1.0.0
 * @category types
 */
export type ODataV4ClientError = HttpClientError.HttpClientError | ParseError | ODataError

/**
 * Combined dependencies for OData V4 operations.
 *
 * @since 1.0.0
 * @category types
 */
export type ODataV4ClientDependencies = ODataClientConfig | HttpClient.HttpClient
