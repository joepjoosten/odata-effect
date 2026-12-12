/**
 * OData Operations - Function Imports and Actions.
 *
 * OData V2: Function Imports (GET or POST, as declared by `m:HttpMethod`)
 * OData V4: Functions (GET, no side effects) and Actions (POST, with side effects)
 *
 * @since 1.0.0
 */
import type * as BigDecimal from "effect/BigDecimal"
import type * as DateTime from "effect/DateTime"
import type * as Duration from "effect/Duration"
import * as Effect from "effect/Effect"
import { type HttpBody, type HttpClient, type HttpClientError, HttpClientRequest } from "effect/http"
import * as Schema from "effect/Schema"
import type { ODataClientConfigService } from "./Config.js"
import type { ODataError, ParseError, SapError } from "./Errors.js"
import { catchODataError, catchODataV4Error, InvalidLiteralError } from "./Errors.js"
import { decodeJsonBody, makeODataHttpClient, type ODataVersion } from "./internal/client.js"
import { ODataCollectionResponse, ODataSingleResponse } from "./OData.js"
import type { Int64 } from "./ODataSchema.js"
import { encodeLiteral, formatTypedUrlValue } from "./ODataUrlFormat.js"
import { ODataV4CollectionResponse, ODataV4ValueResponse } from "./ODataV4.js"

// ============================================================================
// Operation Parameter Types
// ============================================================================

/**
 * Parameter values for function imports and functions.
 *
 * @since 1.0.0
 * @category models
 */
export type OperationParameters = Record<
  string,
  | string
  | number
  | boolean
  | Date
  | DateTime.Utc
  | DateTime.Zoned
  | Duration.Duration
  | Int64
  | BigDecimal.BigDecimal
  | null
  | undefined
>

/**
 * Return type categories for operations.
 *
 * @since 1.0.0
 * @category models
 */
export type OperationReturnType = "void" | "entity" | "collection" | "primitive"

/**
 * Options for serializing operation parameters.
 *
 * @since 1.4.0
 * @category models
 */
export interface ParameterFormatOptions {
  /**
   * EDM type of each parameter (e.g. `{ ID: "Edm.Guid", Kind: "NS.Color" }`),
   * for types that cannot be inferred from the JavaScript value.
   */
  readonly parameterTypes?: Readonly<Record<string, string>> | undefined
}

const formatParameters = (
  version: ODataVersion,
  parameters: OperationParameters | undefined,
  options: ParameterFormatOptions | undefined
): Array<readonly [string, string]> =>
  Object.entries(parameters ?? {})
    .filter((entry): entry is [string, NonNullable<OperationParameters[string]> | null] => entry[1] !== undefined)
    .map(([key, value]) =>
      [
        key,
        encodeLiteral(formatTypedUrlValue(value, { version, edmType: options?.parameterTypes?.[key] }))
      ] as const
    )

// ============================================================================
// Shared execution
// ============================================================================

type Request = HttpClientRequest.HttpClientRequest

const buildRequest = <E>(
  build: () => Request,
  body?: { readonly value: unknown; readonly schema?: Schema.Codec<unknown, unknown> | undefined }
): Effect.Effect<Request, InvalidLiteralError | HttpBody.HttpBodyError | E> =>
  Effect.try({
    try: build,
    catch: (cause) =>
      cause instanceof InvalidLiteralError
        ? cause
        : new InvalidLiteralError({ message: cause instanceof Error ? cause.message : String(cause) })
  }).pipe(
    Effect.flatMap((request) => {
      if (body === undefined || body.value === undefined) return Effect.succeed(request)
      return body.schema
        ? HttpClientRequest.schemaBodyJson(body.schema)(request, body.value)
        : HttpClientRequest.bodyJson(request, body.value)
    })
  )

const run = <A, I, R>(
  version: ODataVersion,
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  request: Effect.Effect<Request, InvalidLiteralError | HttpBody.HttpBodyError>,
  schema: Schema.Codec<A, I, R> | undefined,
  parseMessage: string
): Effect.Effect<A | undefined, unknown, R> =>
  Effect.gen(function*() {
    const response = yield* makeODataHttpClient(config, client, version).execute(yield* request)
    if (schema === undefined) return undefined
    return yield* decodeJsonBody(response, schema, parseMessage)
  }).pipe(Effect.scoped)

// ============================================================================
// V2 Function Imports
// ============================================================================

/**
 * Options for V2 function import execution.
 *
 * @since 1.0.0
 * @category models
 */
export interface FunctionImportOptions extends ParameterFormatOptions {
  /**
   * HTTP method, as declared by the function import's `m:HttpMethod`.
   * Defaults to POST for `executeFunctionImportVoid` and GET otherwise.
   */
  readonly method?: "GET" | "POST" | undefined
}

/**
 * Build URL for a V2 function import, e.g. `GetProducts?Name='O''Brien'&Since=datetime'…'`.
 *
 * Throws `InvalidLiteralError` when a parameter cannot be serialized.
 *
 * @since 1.0.0
 * @category url
 */
export const buildFunctionImportUrl = (
  functionName: string,
  parameters?: OperationParameters,
  options?: ParameterFormatOptions
): string => {
  const params = formatParameters("V2", parameters, options)
    .map(([key, value]) => `${encodeURIComponent(key)}=${value}`)
    .join("&")
  return params ? `${functionName}?${params}` : functionName
}

/**
 * Errors of V2 function imports.
 *
 * @since 1.4.0
 * @category models
 */
export type FunctionImportError =
  | HttpClientError.HttpClientError
  | ParseError
  | SapError
  | ODataError
  | InvalidLiteralError

const runFunctionImport = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionName: string,
  parameters: OperationParameters | undefined,
  options: FunctionImportOptions | undefined,
  defaultMethod: "GET" | "POST",
  schema?: Schema.Codec<A, I, R>
) =>
  run(
    "V2",
    client,
    config,
    buildRequest(() => {
      const url = buildFunctionImportUrl(functionName, parameters, options)
      return (options?.method ?? defaultMethod) === "GET" ? HttpClientRequest.get(url) : HttpClientRequest.post(url)
    }),
    schema,
    "Failed to parse function import response body"
  ).pipe(catchODataError("Function import failed")) as Effect.Effect<A, FunctionImportError, R>

/**
 * Execute a V2 function import that returns nothing.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeFunctionImportVoid = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionName: string,
  parameters?: OperationParameters,
  options?: FunctionImportOptions
): Effect.Effect<void, FunctionImportError, never> =>
  runFunctionImport<void, void, never>(client, config, functionName, parameters, options, "POST")

/**
 * Execute a V2 function import that returns a single entity.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeFunctionImportEntity = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionName: string,
  schema: Schema.Codec<A, I, R>,
  parameters?: OperationParameters,
  options?: FunctionImportOptions
): Effect.Effect<A, FunctionImportError, R> =>
  runFunctionImport(client, config, functionName, parameters, options, "GET", ODataSingleResponse(schema)).pipe(
    Effect.map((data) =>
      data !== null && typeof data === "object" && "d" in data ? (data as { readonly d: A }).d : data as A
    )
  )

/**
 * Execute a V2 function import that returns a collection.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeFunctionImportCollection = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionName: string,
  schema: Schema.Codec<A, I, R>,
  parameters?: OperationParameters,
  options?: FunctionImportOptions
): Effect.Effect<ReadonlyArray<A>, FunctionImportError, R> =>
  runFunctionImport(client, config, functionName, parameters, options, "GET", ODataCollectionResponse(schema)).pipe(
    Effect.map((data) => {
      if ("value" in data) return data.value
      return Array.isArray(data.d) ? data.d : (data.d as { readonly results: ReadonlyArray<A> }).results
    })
  )

/**
 * Execute a V2 function import that returns a primitive value
 * (`{ d: { <FunctionName>: value } }`).
 *
 * @since 1.0.0
 * @category operations
 */
export const executeFunctionImportPrimitive = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionName: string,
  propertyName: string,
  schema: Schema.Codec<A, I, R>,
  parameters?: OperationParameters,
  options?: FunctionImportOptions
): Effect.Effect<A, FunctionImportError, R> =>
  runFunctionImport(
    client,
    config,
    functionName,
    parameters,
    options,
    "GET",
    Schema.Struct({ d: Schema.Struct({ [propertyName]: schema }) })
  ).pipe(Effect.map((data) => (data.d as Record<string, A>)[propertyName]))

// ============================================================================
// V4 Functions and Actions
// ============================================================================

const v4ParameterList = (parameters?: OperationParameters, options?: ParameterFormatOptions): string =>
  formatParameters("V4", parameters, options)
    .map(([key, value]) => `${encodeURIComponent(key)}=${value}`)
    .join(",")

/**
 * Build URL for a V4 function, e.g. `GetNearestAirport(lat=33.0,lon=-118.0)`.
 *
 * Throws `InvalidLiteralError` when a parameter cannot be serialized.
 *
 * @since 1.0.0
 * @category url
 */
export const buildV4FunctionUrl = (
  functionName: string,
  parameters?: OperationParameters,
  options?: ParameterFormatOptions
): string => `${functionName}(${v4ParameterList(parameters, options)})`

/**
 * Build URL for a V4 bound operation, e.g. `People('russell')/NS.GetFriends()`.
 * Actions take no URL parameters: pass their parameters as the request body.
 *
 * @since 1.0.0
 * @category url
 */
export const buildV4BoundOperationUrl = (
  entityPath: string,
  namespace: string,
  operationName: string,
  parameters?: OperationParameters,
  options?: ParameterFormatOptions
): string => `${entityPath}/${namespace}.${operationName}(${v4ParameterList(parameters, options)})`

/**
 * Errors of V4 functions and actions.
 *
 * @since 1.4.0
 * @category models
 */
export type V4OperationError = HttpClientError.HttpClientError | ParseError | ODataError | InvalidLiteralError

/**
 * An operation URL, or a function producing it. Pass a function when building
 * the URL may throw (`InvalidLiteralError`), so the failure surfaces as a typed
 * error of the returned Effect.
 *
 * @since 1.4.0
 * @category models
 */
export type OperationUrl = string | (() => string)

const runV4 = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  method: "GET" | "POST",
  url: OperationUrl,
  schema: Schema.Codec<A, I, R> | undefined,
  message: string,
  body?: { readonly value: unknown; readonly schema?: Schema.Codec<unknown, unknown> | undefined }
) =>
  run(
    "V4",
    client,
    config,
    buildRequest(() => {
      const resolved = typeof url === "function" ? url() : url
      return method === "GET" ? HttpClientRequest.get(resolved) : HttpClientRequest.post(resolved)
    }, body),
    schema,
    `Failed to parse ${message} response body`
  ).pipe(catchODataV4Error(`${message} failed`)) as Effect.Effect<A, V4OperationError, R>

const actionBody = <B, BI>(body: B | undefined, bodySchema: Schema.Codec<B, BI> | undefined) =>
  body === undefined ? undefined : { value: body, schema: bodySchema as Schema.Codec<unknown, unknown> | undefined }

/**
 * Execute a V4 function that returns nothing.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeV4FunctionVoid = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionUrl: OperationUrl
): Effect.Effect<void, V4OperationError, never> =>
  runV4<void, void, never>(client, config, "GET", functionUrl, undefined, "V4 function")

/**
 * Execute a V4 function that returns a single entity.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeV4FunctionEntity = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionUrl: OperationUrl,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, V4OperationError, R> => runV4(client, config, "GET", functionUrl, schema, "V4 function")

/**
 * Execute a V4 function that returns a collection.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeV4FunctionCollection = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionUrl: OperationUrl,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<ReadonlyArray<A>, V4OperationError, R> =>
  runV4(client, config, "GET", functionUrl, ODataV4CollectionResponse(schema), "V4 function").pipe(
    Effect.map((data) => data.value)
  )

/**
 * Execute a V4 function that returns a primitive value (`{ value: … }`).
 *
 * @since 1.0.0
 * @category operations
 */
export const executeV4FunctionPrimitive = <A, I, R>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  functionUrl: OperationUrl,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, V4OperationError, R> =>
  runV4(client, config, "GET", functionUrl, ODataV4ValueResponse(schema), "V4 function").pipe(
    Effect.map((data) => data.value)
  )

/**
 * Execute a V4 action that returns nothing.
 *
 * The body is sent when given; without `bodySchema` it is serialized with
 * `JSON.stringify`.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeV4ActionVoid = <B, BI>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  actionUrl: OperationUrl,
  body?: B,
  bodySchema?: Schema.Codec<B, BI>
): Effect.Effect<void, V4OperationError | HttpBody.HttpBodyError, never> =>
  runV4<void, void, never>(client, config, "POST", actionUrl, undefined, "V4 action", actionBody(body, bodySchema))

/**
 * Execute a V4 action that returns a single entity.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeV4ActionEntity = <A, I, R, B, BI>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  actionUrl: OperationUrl,
  responseSchema: Schema.Codec<A, I, R>,
  body?: B,
  bodySchema?: Schema.Codec<B, BI>
): Effect.Effect<A, V4OperationError | HttpBody.HttpBodyError, R> =>
  runV4(client, config, "POST", actionUrl, responseSchema, "V4 action", actionBody(body, bodySchema))

/**
 * Execute a V4 action that returns a collection.
 *
 * @since 1.0.0
 * @category operations
 */
export const executeV4ActionCollection = <A, I, R, B, BI>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  actionUrl: OperationUrl,
  schema: Schema.Codec<A, I, R>,
  body?: B,
  bodySchema?: Schema.Codec<B, BI>
): Effect.Effect<ReadonlyArray<A>, V4OperationError | HttpBody.HttpBodyError, R> =>
  runV4(client, config, "POST", actionUrl, ODataV4CollectionResponse(schema), "V4 action", actionBody(body, bodySchema))
    .pipe(Effect.map((data) => data.value))

/**
 * Execute a V4 action that returns a primitive value (`{ value: … }`).
 *
 * @since 1.4.0
 * @category operations
 */
export const executeV4ActionPrimitive = <A, I, R, B, BI>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  actionUrl: OperationUrl,
  schema: Schema.Codec<A, I, R>,
  body?: B,
  bodySchema?: Schema.Codec<B, BI>
): Effect.Effect<A, V4OperationError | HttpBody.HttpBodyError, R> =>
  runV4(client, config, "POST", actionUrl, ODataV4ValueResponse(schema), "V4 action", actionBody(body, bodySchema))
    .pipe(Effect.map((data) => data.value))
