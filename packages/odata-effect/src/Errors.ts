/**
 * Error types for OData services.
 *
 * Every operation in this package fails with one of:
 *
 * - `ParseError` — the response body could not be decoded with the given schema.
 * - `SapError` — the service answered with an SAP Gateway (OData V2) error payload.
 * - `ODataError` — any other failure (transport errors, non-2xx responses, OData V4
 *   error payloads, request encoding failures). `status`, `code` and `responseBody`
 *   are filled in whenever the server sent a response.
 * - `InvalidLiteralError` — a value could not be serialized as an OData literal
 *   (for example a malformed GUID). Pure helpers throw it; operations fail with it.
 *
 * @since 1.0.0
 */
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as HttpClientError from "effect/http/HttpClientError"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"

/**
 * SAP error detail schema.
 *
 * @since 1.0.0
 * @category errors
 */
export class SapErrorDetail extends Schema.Class<SapErrorDetail>("SapErrorDetail")({
  code: Schema.String,
  message: Schema.String,
  propertyref: Schema.optional(Schema.String),
  severity: Schema.optional(Schema.String),
  target: Schema.optional(Schema.String)
}) {}

/**
 * SAP error resolution schema.
 *
 * @since 1.0.0
 * @category errors
 */
export class SapErrorResolution extends Schema.Class<SapErrorResolution>("SapErrorResolution")({
  SAP_Transaction: Schema.optional(Schema.String),
  SAP_Note: Schema.optional(Schema.String)
}) {}

/**
 * SAP application info schema.
 *
 * @since 1.0.0
 * @category errors
 */
export class SapApplication extends Schema.Class<SapApplication>("SapApplication")({
  component_id: Schema.optional(Schema.String),
  service_namespace: Schema.optional(Schema.String),
  service_id: Schema.optional(Schema.String),
  service_version: Schema.optional(Schema.String)
}) {}

/**
 * SAP inner error schema.
 *
 * @since 1.0.0
 * @category errors
 */
export class SapInnerError extends Schema.Class<SapInnerError>("SapInnerError")({
  application: Schema.optional(SapApplication),
  transactionid: Schema.optional(Schema.String),
  timestamp: Schema.optional(Schema.String),
  Error_Resolution: Schema.optional(SapErrorResolution),
  errordetails: Schema.optional(Schema.Array(SapErrorDetail))
}) {}

/**
 * SAP error message schema.
 *
 * @since 1.0.0
 * @category errors
 */
export class SapErrorMessage extends Schema.Class<SapErrorMessage>("SapErrorMessage")({
  lang: Schema.optional(Schema.String),
  value: Schema.String
}) {}

/**
 * SAP error body schema.
 *
 * @since 1.0.0
 * @category errors
 */
export class SapErrorBody extends Schema.Class<SapErrorBody>("SapErrorBody")({
  code: Schema.String,
  message: SapErrorMessage,
  innererror: Schema.optional(SapInnerError)
}) {}

/**
 * SAP error response schema (OData V2 JSON error payload).
 *
 * @since 1.0.0
 * @category errors
 */
export const SapErrorResponse = Schema.Struct({
  error: SapErrorBody
})

/**
 * @since 1.0.0
 * @category errors
 */
export type SapErrorResponse = Schema.Schema.Type<typeof SapErrorResponse>

/**
 * A single entry of an OData V4 error payload (`error.details`).
 *
 * @since 1.4.0
 * @category errors
 */
export interface ODataErrorDetail {
  readonly code: string
  readonly message: string
  readonly target?: string | undefined
}

const ODataV4ErrorResponse = Schema.Struct({
  error: Schema.Struct({
    code: Schema.String,
    message: Schema.String,
    target: Schema.optional(Schema.NullOr(Schema.String)),
    details: Schema.optional(Schema.Array(Schema.Struct({
      code: Schema.String,
      message: Schema.String,
      target: Schema.optional(Schema.NullOr(Schema.String))
    })))
  })
})

/**
 * Generic OData error.
 *
 * @since 1.0.0
 * @category errors
 */
export class ODataError extends Data.TaggedError("ODataError")<{
  readonly message: string
  readonly cause?: unknown
  readonly responseBody?: string
  readonly status?: number
  /** Error code from an OData V4 error payload. */
  readonly code?: string
  /** Details from an OData V4 error payload. */
  readonly details?: ReadonlyArray<ODataErrorDetail>
}> {}

/**
 * SAP-specific error returned by the OData service.
 *
 * Produced when the response body is an SAP Gateway error payload
 * (`{ "error": { "code", "message": { "value" }, "innererror" } }`).
 *
 * @since 1.0.0
 * @category errors
 */
export class SapError extends Data.TaggedError("SapError")<{
  readonly code: string
  readonly message: string
  readonly details?: ReadonlyArray<SapErrorDetail>
  readonly innererror?: SapInnerError
  readonly status?: number
  readonly responseBody?: string
  readonly cause?: unknown
}> {}

/**
 * Error when a requested entity is not found.
 *
 * Produced by the CRUD services' `getById` when the service answers 404.
 *
 * @since 1.0.0
 * @category errors
 */
export class EntityNotFoundError extends Data.TaggedError("EntityNotFoundError")<{
  readonly entityType: string
  readonly id: string
}> {}

/**
 * Error when parsing/decoding response data fails.
 *
 * @since 1.0.0
 * @category errors
 */
export class ParseError extends Data.TaggedError("ParseError")<{
  readonly message: string
  readonly cause?: unknown
}> {}

/**
 * Error when a value cannot be serialized as an OData literal
 * (for example a malformed `Edm.Guid`).
 *
 * @since 1.4.0
 * @category errors
 */
export class InvalidLiteralError extends Data.TaggedError("InvalidLiteralError")<{
  readonly message: string
  readonly value?: unknown
}> {}

const findHttpClientError = (cause: unknown): HttpClientError.HttpClientError | undefined => {
  let current: unknown = cause

  for (let depth = 0; depth < 8; depth++) {
    if (HttpClientError.isHttpClientError(current)) {
      return current
    }

    if (typeof current !== "object" || current === null || !("cause" in current)) {
      return undefined
    }

    current = (current as { readonly cause?: unknown }).cause
  }

  return undefined
}

const decodeJson = (body: string): unknown => {
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

const decodeSapError = Schema.decodeUnknownOption(SapErrorResponse)
const decodeV4Error = Schema.decodeUnknownOption(ODataV4ErrorResponse)

/**
 * Turn an HTTP status and response body into the most specific error:
 * an SAP error payload becomes `SapError`, an OData V4 error payload an
 * `ODataError` with `code` and `details`, anything else a plain `ODataError`.
 *
 * @since 1.4.0
 * @category constructors
 */
export const errorFromResponseBody = (
  message: string,
  options: {
    readonly status?: number | undefined
    readonly responseBody?: string | undefined
    readonly cause?: unknown
    /** Recognize SAP Gateway (V2) error payloads; defaults to true. */
    readonly sapErrors?: boolean | undefined
  }
): ODataError | SapError => {
  const { cause, responseBody, status } = options
  const hasBody = responseBody !== undefined && responseBody.trim() !== ""
  const json = hasBody ? decodeJson(responseBody) : undefined

  const sap = json === undefined || options.sapErrors === false ? Option.none() : decodeSapError(json)
  if (Option.isSome(sap)) {
    const { code, innererror, message: sapMessage } = sap.value.error
    return new SapError({
      code,
      message: sapMessage.value,
      ...(innererror?.errordetails ? { details: innererror.errordetails } : {}),
      ...(innererror ? { innererror } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(hasBody ? { responseBody } : {}),
      cause
    })
  }

  const v4 = json === undefined ? Option.none() : decodeV4Error(json)
  if (Option.isSome(v4)) {
    const { code, details, message: v4Message } = v4.value.error
    return new ODataError({
      message: `${message}: ${v4Message}`,
      code,
      ...(details
        ? {
          details: details.map((d) => ({
            code: d.code,
            message: d.message,
            ...(d.target != null ? { target: d.target } : {})
          }))
        }
        : {}),
      ...(status !== undefined ? { status } : {}),
      ...(hasBody ? { responseBody } : {}),
      cause
    })
  }

  return new ODataError({
    message: hasBody ? `${message}: ${responseBody}` : message,
    cause,
    ...(hasBody ? { responseBody } : {}),
    ...(status !== undefined ? { status } : {})
  })
}

/**
 * Build the error for a failed request, reading the response body (if any)
 * to extract SAP / OData V4 error details.
 *
 * @since 1.0.0
 * @category constructors
 */
export const makeODataError = (
  message: string,
  cause?: unknown,
  options?: { readonly sapErrors?: boolean | undefined }
): Effect.Effect<ODataError | SapError> => {
  const httpError = findHttpClientError(cause)
  const response = httpError?.response

  if (response === undefined) {
    return Effect.succeed(new ODataError({ message, cause }))
  }

  return response.text.pipe(
    Effect.match({
      onFailure: () => new ODataError({ message, cause, status: response.status }),
      onSuccess: (responseBody) =>
        errorFromResponseBody(message, { status: response.status, responseBody, cause, ...options })
    })
  )
}

type PassThroughError = ParseError | SapError | ODataError | InvalidLiteralError | EntityNotFoundError

const isPassThroughError = (u: unknown): u is PassThroughError =>
  u instanceof ParseError || u instanceof SapError || u instanceof ODataError ||
  u instanceof InvalidLiteralError || u instanceof EntityNotFoundError

/**
 * Normalize the failures of an OData V2 request.
 *
 * Errors already produced by this package (`ParseError`, `SapError`,
 * `ODataError`, `InvalidLiteralError`, `EntityNotFoundError`) pass through
 * unchanged; anything else (HTTP transport/status errors, body encoding errors)
 * becomes an `ODataError`, or a `SapError` when the response body is an SAP
 * Gateway error payload. Both carry the response status and body.
 *
 * @since 1.0.0
 * @category combinators
 */
export const catchODataError = (message: string) =>
<A, E, R>(
  effect: Effect.Effect<A, E, R>
): Effect.Effect<A, ODataError | SapError | Extract<E, PassThroughError>, R> =>
  Effect.catch(
    effect,
    (cause): Effect.Effect<never, ODataError | SapError | Extract<E, PassThroughError>> =>
      isPassThroughError(cause)
        ? Effect.fail(cause as Extract<E, PassThroughError>)
        : Effect.flatMap(makeODataError(message, cause), Effect.fail)
  )

/**
 * Like `catchODataError`, for OData V4 requests: error payloads are read in
 * the OData V4 JSON format, so the result never contains a `SapError`
 * (unless one was raised upstream).
 *
 * @since 1.4.0
 * @category combinators
 */
export const catchODataV4Error = (message: string) =>
<A, E, R>(
  effect: Effect.Effect<A, E, R>
): Effect.Effect<A, ODataError | Extract<E, PassThroughError>, R> =>
  Effect.catch(
    effect,
    (cause): Effect.Effect<never, ODataError | Extract<E, PassThroughError>> =>
      isPassThroughError(cause)
        ? Effect.fail(cause as Extract<E, PassThroughError>)
        : Effect.flatMap(makeODataError(message, cause, { sapErrors: false }), (error) =>
          Effect.fail(error as ODataError))
  )

/**
 * Error when query options cannot be used with the requested operation
 * (for example `$select` on a read that decodes with the full entity schema).
 *
 * @since 1.4.0
 * @category errors
 */
export class InvalidQueryError extends Data.TaggedError("InvalidQueryError")<{
  readonly message: string
}> {}
