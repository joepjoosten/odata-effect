/**
 * OData Batch Request Support.
 *
 * Supports OData `$batch` operations for executing multiple requests in a single HTTP call.
 * - V2: multipart/mixed format
 * - V4: multipart/mixed or JSON format
 *
 * **Request URLs.** The `url` of a batch request is relative to the service root.
 * A leading `/` is stripped (`"/Products"` and `"Products"` are the same request);
 * absolute URLs (`https://…`) are passed through unchanged.
 *
 * **Request ids.** Every request carries an id that is sent as its `Content-ID`
 * (multipart) or `id` (JSON). Requests without an id get a sequential one
 * (`"1"`, `"2"`, …, skipping ids already in use); changesets without an id get
 * `"changeset_1"`, `"changeset_2"`, …. Ids must be unique within a batch.
 * Responses are matched back to the request ids: by `Content-ID` when the
 * server echoes it, otherwise by position.
 *
 * **Response count.** A batch response must contain one response per request.
 * Fewer responses are accepted only when one of the returned responses failed
 * (the service stops processing after the first failure unless
 * `continueOnError` is set); any other mismatch fails with a `ParseError`.
 *
 * @since 1.0.0
 */
import * as Effect from "effect/Effect"
import { type HttpClient, HttpClientRequest, type HttpClientResponse } from "effect/http"
import * as Schema from "effect/Schema"
import type { ODataClientConfigService } from "./Config.js"
import {
  catchODataError,
  catchODataV4Error,
  errorFromResponseBody,
  ODataError,
  ParseError,
  type SapError
} from "./Errors.js"
import {
  decodeJsonBody,
  isAbsoluteUrl,
  makeODataHttpClient,
  makeWriteRequest,
  normalizeServicePath,
  type ODataVersion
} from "./internal/client.js"

// ============================================================================
// Batch Request Types
// ============================================================================

/**
 * HTTP method for batch operations.
 *
 * @since 1.0.0
 * @category models
 */
export type BatchHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "MERGE"

/**
 * A single request within a batch.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchRequest {
  /**
   * Identifier of this request within the batch, sent as its `Content-ID`.
   * Generated (`"1"`, `"2"`, …) when omitted. Must be unique within the batch.
   */
  readonly id?: string | undefined
  /** HTTP method */
  readonly method: BatchHttpMethod
  /**
   * Request URL, relative to the service root. A leading `/` is stripped;
   * absolute URLs (`https://…`) are sent unchanged.
   */
  readonly url: string
  /** Optional request headers. Names must be HTTP tokens; values must not contain CR or LF. */
  readonly headers?: Record<string, string> | undefined
  /**
   * Optional request body (for POST/PUT/PATCH/MERGE), sent as JSON.
   * Only `undefined` means "no body"; `0`, `false`, `""` and `null` are sent.
   */
  readonly body?: unknown
}

/**
 * A changeset groups multiple operations that should be executed atomically.
 * If any operation fails, all operations in the changeset are rolled back.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchChangeset {
  readonly type: "changeset"
  /** Identifier of this changeset; generated (`"changeset_1"`, …) when omitted. */
  readonly id?: string | undefined
  /** Requests within this changeset (must be CUD operations, not GET) */
  readonly requests: ReadonlyArray<BatchRequest>
}

/**
 * A batch can contain individual GET requests or changesets.
 *
 * @since 1.0.0
 * @category models
 */
export type BatchOperation = BatchRequest | BatchChangeset

/**
 * Response for a single request within a batch.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchResponse {
  /** The id of the request this response corresponds to */
  readonly id: string
  /** HTTP status code */
  readonly status: number
  /** HTTP status text (the reason phrase, or the standard text when the server sent none) */
  readonly statusText: string
  /** Response headers (lower-case names) */
  readonly headers: Record<string, string>
  /** Response body (parsed JSON, raw text, or `null` when empty) */
  readonly body: unknown
}

/**
 * Response for a changeset within a batch.
 *
 * When the service rejects a changeset as a whole it answers with a single
 * error response instead of one response per request; that error response is
 * then reported for every request of the changeset (with the request's id).
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchChangesetResponse {
  readonly type: "changeset"
  /** The id of the changeset this response corresponds to */
  readonly id: string
  /** Whether all operations in the changeset succeeded */
  readonly success: boolean
  /** Individual responses for requests in the changeset */
  readonly responses: ReadonlyArray<BatchResponse>
}

/**
 * Combined batch response type.
 *
 * @since 1.0.0
 * @category models
 */
export type BatchOperationResponse = BatchResponse | BatchChangesetResponse

const isChangeset = <T extends BatchOperation | PreparedOperation>(
  op: T
): op is Extract<T, { readonly type: "changeset" }> => "type" in op && op.type === "changeset"

const isChangesetResponse = (response: BatchOperationResponse): response is BatchChangesetResponse =>
  "type" in response && response.type === "changeset"

const isSuccessStatus = (status: number): boolean => status >= 200 && status < 300

// ============================================================================
// Batch Request Builder
// ============================================================================

/**
 * Builder for constructing batch requests.
 *
 * Changeset semantics:
 * - `get` adds a standalone request.
 * - `post`, `put`, `patch`, `merge` and `delete` are added to an *implicit*
 *   changeset: consecutive calls share one changeset, and a new implicit
 *   changeset starts after any other operation (`get`, `addRequest`,
 *   `addChangeset`, or an explicit `beginChangeset()…endChangeset()`).
 *   Requests are never added to an explicitly built changeset after it ended.
 * - `beginChangeset()` starts an explicit changeset; it is added to the
 *   batch when `endChangeset()` is called.
 *
 * Generated ids are `request_1`, `request_2`, … for requests and
 * `changeset_1`, … for changesets (requests of an explicit changeset get
 * `changeset_N_request_M`).
 *
 * @since 1.0.0
 * @category models
 */
export class BatchBuilder {
  private readonly operations: Array<BatchOperation> = []
  private requestCounter = 0
  private changesetCounter = 0
  /** Index of the implicit changeset that CUD calls currently extend, if any. */
  private implicitChangeset: number | undefined = undefined

  /**
   * Add a standalone GET request to the batch.
   *
   * @since 1.0.0
   */
  get(url: string, headers?: Record<string, string>): this {
    return this.addRequest({ id: this.nextRequestId(), method: "GET", url, headers })
  }

  /**
   * Add a POST request to the batch. Consecutive CUD calls are grouped into
   * one implicit changeset (see the class documentation).
   *
   * @since 1.0.0
   */
  post(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.addToChangeset({ id: this.nextRequestId(), method: "POST", url, headers, body })
  }

  /**
   * Add a PATCH request to the batch (implicit changeset, see `post`).
   *
   * @since 1.0.0
   */
  patch(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.addToChangeset({ id: this.nextRequestId(), method: "PATCH", url, headers, body })
  }

  /**
   * Add a MERGE request to the batch (V2; implicit changeset, see `post`).
   *
   * @since 1.0.0
   */
  merge(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.addToChangeset({ id: this.nextRequestId(), method: "MERGE", url, headers, body })
  }

  /**
   * Add a PUT request to the batch (implicit changeset, see `post`).
   *
   * @since 1.0.0
   */
  put(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.addToChangeset({ id: this.nextRequestId(), method: "PUT", url, headers, body })
  }

  /**
   * Add a DELETE request to the batch (implicit changeset, see `post`).
   *
   * @since 1.0.0
   */
  delete(url: string, headers?: Record<string, string>): this {
    return this.addToChangeset({ id: this.nextRequestId(), method: "DELETE", url, headers })
  }

  /**
   * Start an explicit changeset. It is added to the batch by `endChangeset()`.
   *
   * @since 1.0.0
   */
  beginChangeset(): ChangesetBuilder {
    return new ChangesetBuilder(this, `changeset_${++this.changesetCounter}`)
  }

  /**
   * Add a raw standalone request to the batch.
   *
   * @since 1.0.0
   */
  addRequest(request: BatchRequest): this {
    this.operations.push(request)
    this.implicitChangeset = undefined
    return this
  }

  /**
   * Add a changeset to the batch.
   *
   * @since 1.0.0
   */
  addChangeset(changeset: BatchChangeset): this {
    this.operations.push(changeset)
    this.implicitChangeset = undefined
    return this
  }

  /**
   * Get all operations in this batch.
   *
   * @since 1.0.0
   */
  getOperations(): ReadonlyArray<BatchOperation> {
    return this.operations
  }

  /**
   * Build the batch operations.
   *
   * @since 1.0.0
   */
  build(): ReadonlyArray<BatchOperation> {
    return this.operations
  }

  private nextRequestId(): string {
    return `request_${++this.requestCounter}`
  }

  private addToChangeset(request: BatchRequest): this {
    const index = this.implicitChangeset
    const current = index === undefined ? undefined : this.operations[index]
    if (index !== undefined && current !== undefined && isChangeset(current)) {
      this.operations[index] = { ...current, requests: [...current.requests, request] }
    } else {
      this.operations.push({ type: "changeset", id: `changeset_${++this.changesetCounter}`, requests: [request] })
      this.implicitChangeset = this.operations.length - 1
    }
    return this
  }
}

/**
 * Builder for constructing an explicit changeset within a batch.
 *
 * @since 1.0.0
 * @category models
 */
export class ChangesetBuilder {
  private readonly requests: Array<BatchRequest> = []
  private requestCounter = 0

  constructor(
    private readonly parent: BatchBuilder,
    private readonly changesetId: string
  ) {}

  /**
   * Add a POST request to the changeset.
   *
   * @since 1.0.0
   */
  post(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.add("POST", url, headers, body)
  }

  /**
   * Add a PATCH request to the changeset.
   *
   * @since 1.0.0
   */
  patch(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.add("PATCH", url, headers, body)
  }

  /**
   * Add a MERGE request to the changeset (V2).
   *
   * @since 1.0.0
   */
  merge(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.add("MERGE", url, headers, body)
  }

  /**
   * Add a PUT request to the changeset.
   *
   * @since 1.0.0
   */
  put(url: string, body: unknown, headers?: Record<string, string>): this {
    return this.add("PUT", url, headers, body)
  }

  /**
   * Add a DELETE request to the changeset.
   *
   * @since 1.0.0
   */
  delete(url: string, headers?: Record<string, string>): this {
    return this.add("DELETE", url, headers, undefined)
  }

  /**
   * End the changeset, add it to the batch and return the batch builder.
   *
   * @since 1.0.0
   */
  endChangeset(): BatchBuilder {
    return this.parent.addChangeset({ type: "changeset", id: this.changesetId, requests: [...this.requests] })
  }

  private add(method: BatchHttpMethod, url: string, headers: Record<string, string> | undefined, body: unknown): this {
    this.requests.push({ id: `${this.changesetId}_request_${++this.requestCounter}`, method, url, headers, body })
    return this
  }
}

/**
 * Create a new batch request builder.
 *
 * @since 1.0.0
 * @category constructors
 */
export const createBatchBuilder = (): BatchBuilder => new BatchBuilder()

// ============================================================================
// Request preparation (ids, validation)
// ============================================================================

interface PreparedRequest {
  readonly id: string
  readonly method: BatchHttpMethod
  readonly url: string
  readonly headers: ReadonlyArray<readonly [string, string]>
  readonly body: unknown
}

interface PreparedChangeset {
  readonly type: "changeset"
  readonly id: string
  readonly requests: ReadonlyArray<PreparedRequest>
}

type PreparedOperation = PreparedRequest | PreparedChangeset

const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
const FORBIDDEN_CHARS = /[\r\n\0]/

const invalidRequest = (message: string): never => {
  throw new ODataError({ message })
}

const prepareHeaders = (
  headers: Record<string, string> | undefined
): ReadonlyArray<readonly [string, string]> =>
  Object.entries(headers ?? {}).map(([name, value]) => {
    if (!HEADER_NAME.test(name)) invalidRequest(`Invalid batch request header name: ${JSON.stringify(name)}`)
    const text = String(value)
    if (FORBIDDEN_CHARS.test(text)) {
      invalidRequest(`Invalid batch request header value for ${name}: must not contain CR, LF or NUL`)
    }
    return [name, text] as const
  })

/**
 * Assign ids to operations without one and validate ids, URLs and headers.
 * Throws `ODataError` on invalid input.
 */
const prepareOperations = (operations: ReadonlyArray<BatchOperation>): ReadonlyArray<PreparedOperation> => {
  const used = new Set<string>()
  const claim = (id: string, what: string): string => {
    if (FORBIDDEN_CHARS.test(id) || id.trim() === "" || /[<>\s]/.test(id)) {
      invalidRequest(`Invalid batch ${what} id: ${JSON.stringify(id)}`)
    }
    if (used.has(id)) invalidRequest(`Duplicate batch ${what} id: ${JSON.stringify(id)}`)
    used.add(id)
    return id
  }
  // Reserve explicit ids first so generated ids never collide with them.
  for (const op of operations) {
    if (isChangeset(op)) {
      if (op.id !== undefined) claim(op.id, "changeset")
      for (const r of op.requests) if (r.id !== undefined) claim(r.id, "request")
    } else if (op.id !== undefined) {
      claim(op.id, "request")
    }
  }
  let requestCounter = 0
  let changesetCounter = 0
  const generate = (prefix: string, next: () => number): string => {
    let id = `${prefix}${next()}`
    while (used.has(id)) id = `${prefix}${next()}`
    used.add(id)
    return id
  }
  const prepareRequest = (request: BatchRequest): PreparedRequest => {
    if (FORBIDDEN_CHARS.test(request.url)) invalidRequest("Invalid batch request URL: must not contain CR, LF or NUL")
    return {
      id: request.id ?? generate("", () => ++requestCounter),
      method: request.method,
      url: request.url,
      headers: prepareHeaders(request.headers),
      body: request.body
    }
  }
  return operations.map((op): PreparedOperation =>
    isChangeset(op)
      ? {
        type: "changeset",
        // requests first so that generated request ids follow document order
        requests: op.requests.map(prepareRequest),
        id: op.id ?? generate("changeset_", () => ++changesetCounter)
      }
      : prepareRequest(op)
  )
}

/** Resolve a batch request URL against the service path (see module docs). */
const batchRequestUrl = (url: string, servicePath: string): string =>
  isAbsoluteUrl(url) ? url : `${normalizeServicePath(servicePath)}${url.replace(/^\/+/, "")}`

/** Resolve a batch request URL relative to the service root (V4 JSON format). */
const relativeBatchUrl = (url: string): string => isAbsoluteUrl(url) ? url : url.replace(/^\/+/, "")

// ============================================================================
// Multipart Serialization
// ============================================================================

const CRLF = "\r\n"

/**
 * Generate a unique boundary string for multipart messages.
 *
 * @since 1.0.0
 * @category utils
 */
export const generateBoundary = (prefix: string): string =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`

const multipartBody = (boundary: string, parts: ReadonlyArray<string>): string =>
  parts.map((part) => `--${boundary}${CRLF}${part}${CRLF}`).join("") + `--${boundary}--`

const serializeRequestPart = (request: PreparedRequest, servicePath: string): string => {
  const headers = new Map<string, readonly [string, string]>()
  const set = (name: string, value: string) => headers.set(name.toLowerCase(), [name, value])
  set("Accept", "application/json")
  const hasBody = request.body !== undefined
  if (hasBody) set("Content-Type", "application/json")
  for (const [name, value] of request.headers) set(name, value)

  const target = batchRequestUrl(request.url, servicePath).replace(/ /g, "%20")
  const head = [
    "Content-Type: application/http",
    "Content-Transfer-Encoding: binary",
    `Content-ID: ${request.id}`
  ]
  const lines = [`${request.method} ${target} HTTP/1.1`, ...Array.from(headers.values(), ([n, v]) => `${n}: ${v}`)]
  return head.join(CRLF) + CRLF + CRLF + lines.join(CRLF) + CRLF + CRLF +
    (hasBody ? JSON.stringify(request.body) : "")
}

const serializeMultipart = (
  operations: ReadonlyArray<PreparedOperation>,
  servicePath: string
): { readonly body: string; readonly boundary: string } => {
  const boundary = generateBoundary("batch")
  const parts = operations.map((op) => {
    if (!isChangeset(op)) return serializeRequestPart(op, servicePath)
    const changesetBoundary = generateBoundary("changeset")
    return `Content-Type: multipart/mixed; boundary=${changesetBoundary}${CRLF}${CRLF}` +
      multipartBody(changesetBoundary, op.requests.map((r) => serializeRequestPart(r, servicePath)))
  })
  return { body: multipartBody(boundary, parts) + CRLF, boundary }
}

/**
 * Serialize a batch request to the OData V2 multipart/mixed format.
 *
 * Every request part carries a `Content-ID` header (see the module
 * documentation for how ids are assigned). Throws `ODataError` when a header
 * name or value, a URL or an id is invalid (e.g. contains CR/LF) or ids are
 * not unique.
 *
 * @since 1.0.0
 * @category serialization
 */
export const serializeBatchV2 = (
  operations: ReadonlyArray<BatchOperation>,
  servicePath: string
): { body: string; boundary: string } => serializeMultipart(prepareOperations(operations), servicePath)

/**
 * Serialize a batch request to the OData V4 multipart/mixed format.
 *
 * Same wire format as `serializeBatchV2`; every request part (including
 * requests inside changesets, where OData V4 requires it) carries a
 * `Content-ID`. The `OData-Version` header is sent on the outer `$batch`
 * request.
 *
 * @since 1.4.0
 * @category serialization
 */
export const serializeBatchV4Multipart = (
  operations: ReadonlyArray<BatchOperation>,
  servicePath: string
): { body: string; boundary: string } => serializeMultipart(prepareOperations(operations), servicePath)

// ============================================================================
// V4 Batch Serialization (JSON format)
// ============================================================================

/**
 * V4 JSON batch request format.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchRequestV4Json {
  readonly requests: ReadonlyArray<BatchRequestItemV4>
}

/**
 * V4 JSON batch request item.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchRequestItemV4 {
  readonly id: string
  readonly method: BatchHttpMethod
  /** URL relative to the service root, or an absolute URL */
  readonly url: string
  readonly headers?: Record<string, string> | undefined
  readonly body?: unknown
  /** For atomicity group (changeset equivalent) */
  readonly atomicityGroup?: string | undefined
  /** For referencing results of previous requests */
  readonly dependsOn?: ReadonlyArray<string> | undefined
}

const toJsonItem = (request: PreparedRequest, atomicityGroup: string | undefined): BatchRequestItemV4 => {
  const hasBody = request.body !== undefined
  const headers: Record<string, string> = {}
  if (hasBody && !request.headers.some(([n]) => n.toLowerCase() === "content-type")) {
    headers["content-type"] = "application/json"
  }
  for (const [name, value] of request.headers) headers[name] = value
  return {
    id: request.id,
    method: request.method,
    url: relativeBatchUrl(request.url),
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
    ...(hasBody ? { body: request.body } : {}),
    ...(atomicityGroup !== undefined ? { atomicityGroup } : {})
  }
}

/**
 * Serialize a batch request to the OData V4 JSON format.
 *
 * Requests keep their order; requests of a changeset share an
 * `atomicityGroup` equal to the changeset id. Throws `ODataError` on invalid
 * headers, URLs or ids (see `serializeBatchV2`).
 *
 * @since 1.0.0
 * @category serialization
 */
export const serializeBatchV4Json = (operations: ReadonlyArray<BatchOperation>): BatchRequestV4Json => ({
  requests: prepareOperations(operations).flatMap((op) =>
    isChangeset(op) ? op.requests.map((r) => toJsonItem(r, op.id)) : [toJsonItem(op, undefined)]
  )
})

// ============================================================================
// Multipart Response Parsing
// ============================================================================

interface MimeHttpPart {
  readonly kind: "http"
  readonly contentId: string | undefined
  readonly response: Omit<BatchResponse, "id">
}

interface MimeChangesetPart {
  readonly kind: "changeset"
  readonly contentId: string | undefined
  readonly parts: ReadonlyArray<MimeHttpPart>
}

type MimePart = MimeHttpPart | MimeChangesetPart

const parseFailure = (message: string): never => {
  throw new ParseError({ message })
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * Extract the `boundary` parameter from a multipart content type
 * (quoted or unquoted).
 *
 * @since 1.4.0
 * @category parsing
 */
export const extractBoundary = (contentType: string): string | undefined => {
  const match = /(?:^|;)\s*boundary\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s;,]+))/i.exec(contentType)
  if (!match) return undefined
  return match[1] !== undefined ? match[1].replace(/\\(.)/g, "$1") : match[2]
}

/** Split a multipart body into its parts (RFC 2046: delimiters only at line start). */
const splitMultipart = (text: string, boundary: string): ReadonlyArray<string> => {
  const delimiter = new RegExp(`(?:^|\\r?\\n)--${escapeRegExp(boundary)}(--)?[ \\t]*(?=\\r?\\n|$)`, "g")
  const parts: Array<string> = []
  let start: number | undefined = undefined
  let closed = false
  for (const match of text.matchAll(delimiter)) {
    if (start !== undefined) parts.push(text.slice(start, match.index))
    if (match[1] !== undefined) {
      closed = true
      break
    }
    start = match.index + match[0].length
  }
  if (start === undefined) parseFailure(`Multipart body does not contain the boundary "${boundary}"`)
  if (!closed) parseFailure(`Multipart body is missing the closing boundary "--${boundary}--"`)
  // strip the line break that ends the delimiter line
  return parts.map((part) => part.replace(/^\r?\n/, ""))
}

/** Split an entity into header lines and body at the first empty line (CRLF or LF). */
const splitHead = (text: string): { readonly lines: ReadonlyArray<string>; readonly body: string } => {
  const lines: Array<string> = []
  const lineBreak = /\r?\n/g
  let start = 0
  for (const match of text.matchAll(lineBreak)) {
    const line = text.slice(start, match.index)
    start = match.index + match[0].length
    if (line === "") return { lines, body: text.slice(start) }
    lines.push(line)
  }
  const rest = text.slice(start)
  if (rest !== "") lines.push(rest)
  return { lines, body: "" }
}

const parseHeaderLines = (lines: ReadonlyArray<string>): Record<string, string> => {
  const headers: Record<string, string> = {}
  let last: string | undefined
  for (const line of lines) {
    if (/^[ \t]/.test(line) && last !== undefined) {
      headers[last] = `${headers[last]} ${line.trim()}`
      continue
    }
    const colon = line.indexOf(":")
    if (colon <= 0) continue
    last = line.slice(0, colon).trim().toLowerCase()
    headers[last] = line.slice(colon + 1).trim()
  }
  return headers
}

const stripContentId = (value: string | undefined): string | undefined =>
  value === undefined ? undefined : value.replace(/^<|>$/g, "").trim() || undefined

const STATUS_TEXTS: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  304: "Not Modified",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  412: "Precondition Failed",
  424: "Failed Dependency",
  428: "Precondition Required",
  500: "Internal Server Error",
  501: "Not Implemented",
  503: "Service Unavailable"
}

const statusText = (status: number): string => STATUS_TEXTS[status] ?? ""

const parseBody = (text: string): unknown => {
  const trimmed = text.trim()
  if (trimmed === "") return null
  try {
    return JSON.parse(trimmed)
  } catch {
    return trimmed
  }
}

const parseHttpPart = (mimeHeaders: Record<string, string>, entity: string): MimeHttpPart => {
  const { body, lines } = splitHead(entity.replace(/^(?:\r?\n)+/, ""))
  const [statusLine, ...headerLines] = lines
  const match = statusLine === undefined
    ? null
    : /^HTTP\/\d(?:\.\d)?[ \t]+(\d{3})(?:[ \t]+(.*))?$/.exec(statusLine.trim())
  if (match === null) return parseFailure(`Invalid HTTP status line in batch response part: ${String(statusLine)}`)
  const status = Number(match[1])
  const headers = parseHeaderLines(headerLines)
  return {
    kind: "http",
    contentId: stripContentId(mimeHeaders["content-id"] ?? headers["content-id"]),
    response: { status, statusText: match[2]?.trim() || statusText(status), headers, body: parseBody(body) }
  }
}

const parsePart = (part: string, nested: boolean): MimePart => {
  const { body, lines } = splitHead(part)
  const mimeHeaders = parseHeaderLines(lines)
  const contentType = mimeHeaders["content-type"] ?? ""
  if (/^\s*multipart\/mixed/i.test(contentType)) {
    if (nested) parseFailure("Nested changesets are not allowed in a batch response")
    const boundary = extractBoundary(contentType) ??
      parseFailure("Changeset response part has no boundary parameter")
    return {
      kind: "changeset",
      contentId: stripContentId(mimeHeaders["content-id"]),
      parts: splitMultipart(body, boundary).map((p) => parsePart(p, true) as MimeHttpPart)
    }
  }
  return parseHttpPart(mimeHeaders, body)
}

const parseMultipartResponse = (text: string, boundary: string): ReadonlyArray<MimePart> =>
  splitMultipart(text, boundary).map((part) => parsePart(part, false))

/**
 * Assign response parts to expected ids: by Content-ID when it matches an
 * expected id, otherwise by position among the unassigned ids.
 */
const assignIds = <P extends { readonly contentId: string | undefined }>(
  parts: ReadonlyArray<P>,
  ids: ReadonlyArray<string>
): ReadonlyArray<readonly [number, P]> => {
  const assigned = new Map<number, P>()
  const byContentId = new Set<P>()
  for (const part of parts) {
    const index = part.contentId === undefined ? -1 : ids.indexOf(part.contentId)
    if (index >= 0 && !assigned.has(index)) {
      assigned.set(index, part)
      byContentId.add(part)
    }
  }
  let next = 0
  for (const part of parts) {
    if (byContentId.has(part)) continue
    while (assigned.has(next)) next++
    assigned.set(next, part)
  }
  return Array.from(assigned.entries()).sort(([a], [b]) => a - b)
}

const countMismatch = (expected: number, actual: number): never =>
  parseFailure(`Batch response contains ${actual} response(s) but the request contained ${expected}`)

const hasFailure = (responses: ReadonlyArray<{ readonly status: number }>): boolean =>
  responses.some((r) => !isSuccessStatus(r.status))

/** Validate the number of responses: more is never allowed, fewer only after a failure. */
const checkCount = (expected: number, responses: ReadonlyArray<{ readonly status: number }>): void => {
  if (responses.length > expected || (responses.length < expected && !hasFailure(responses))) {
    countMismatch(expected, responses.length)
  }
}

const changesetResponse = (id: string, responses: ReadonlyArray<BatchResponse>): BatchChangesetResponse => ({
  type: "changeset",
  id,
  success: responses.length > 0 && !hasFailure(responses),
  responses
})

const matchChangeset = (op: PreparedChangeset, part: MimePart): BatchChangesetResponse => {
  if (part.kind === "http") {
    // The service rejected the whole changeset with a single response.
    if (isSuccessStatus(part.response.status)) {
      return parseFailure(`Expected a multipart response for changeset "${op.id}"`)
    }
    return changesetResponse(op.id, op.requests.map((r) => ({ id: r.id, ...part.response })))
  }
  const ids = op.requests.map((r) => r.id)
  if (part.parts.length > ids.length) countMismatch(ids.length, part.parts.length)
  const responses = assignIds(part.parts, ids).map(([index, p]) => ({ id: ids[index], ...p.response }))
  checkCount(ids.length, responses)
  return changesetResponse(op.id, responses)
}

const matchMultipart = (
  parts: ReadonlyArray<MimePart>,
  operations: ReadonlyArray<PreparedOperation>
): ReadonlyArray<BatchOperationResponse> => {
  if (parts.length > operations.length) countMismatch(operations.length, parts.length)
  const ids = operations.map((op) => op.id)
  const results = assignIds(parts, ids).map(([index, part]): BatchOperationResponse => {
    const op = operations[index]
    if (isChangeset(op)) return matchChangeset(op, part)
    if (part.kind === "changeset") return parseFailure(`Expected a single response for request "${op.id}"`)
    return { id: op.id, ...part.response }
  })
  if (results.length < operations.length && !hasFailure(results.flatMap(flattenResponse))) {
    countMismatch(operations.length, results.length)
  }
  return results
}

const unmatched = (parts: ReadonlyArray<MimePart>): ReadonlyArray<BatchOperationResponse> => {
  let index = 0
  return parts.map((part): BatchOperationResponse => {
    index++
    if (part.kind === "http") return { id: part.contentId ?? String(index), ...part.response }
    let inner = 0
    const responses = part.parts.map((p) => ({ id: p.contentId ?? `${index}.${++inner}`, ...p.response }))
    return changesetResponse(part.contentId ?? `changeset_${index}`, responses)
  })
}

/**
 * Parse an OData multipart/mixed batch response (V2, or V4 multipart).
 *
 * With `operations` (the operations that were sent), responses are matched
 * back to the request and changeset ids (see the module documentation) and the
 * response count is validated. Without `operations`, ids come from the
 * `Content-ID` of each part, or its 1-based position (`"2"`, inner changeset
 * parts `"2.1"`), and changeset ids are `changeset_<position>`.
 *
 * Throws `ParseError` when the body is malformed or does not match the
 * operations.
 *
 * @since 1.0.0
 * @category parsing
 */
export const parseBatchResponseV2 = (
  responseText: string,
  boundary: string,
  operations?: ReadonlyArray<BatchOperation>
): ReadonlyArray<BatchOperationResponse> => {
  const parts = parseMultipartResponse(responseText, boundary)
  return operations === undefined ? unmatched(parts) : matchMultipart(parts, prepareOperations(operations))
}

// ============================================================================
// V4 Batch Response Parsing (JSON format)
// ============================================================================

/**
 * V4 JSON batch response format.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchResponseV4Json {
  readonly responses: ReadonlyArray<BatchResponseItemV4>
}

/**
 * V4 JSON batch response item.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchResponseItemV4 {
  readonly id: string
  readonly status: number
  readonly headers?: Record<string, string> | undefined
  readonly body?: unknown
  readonly atomicityGroup?: string | undefined
}

/**
 * Schema for V4 JSON batch response.
 *
 * @since 1.0.0
 * @category schemas
 */
export const BatchResponseV4JsonSchema = Schema.Struct({
  responses: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      status: Schema.Number,
      headers: Schema.optional(Schema.Record(Schema.String, Schema.String)),
      body: Schema.optional(Schema.Unknown),
      atomicityGroup: Schema.optional(Schema.String)
    })
  )
})

const toBatchResponse = (item: BatchResponseItemV4, id: string = item.id): BatchResponse => ({
  id,
  status: item.status,
  statusText: statusText(item.status),
  headers: Object.fromEntries(Object.entries(item.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
  body: item.body ?? null
})

/** Group responses by atomicity group, in the order the groups first appear. */
const groupV4Json = (response: BatchResponseV4Json): ReadonlyArray<BatchOperationResponse> => {
  const results: Array<BatchOperationResponse> = []
  const groups = new Map<string, Array<BatchResponse>>()
  for (const item of response.responses) {
    if (item.atomicityGroup === undefined) {
      results.push(toBatchResponse(item))
      continue
    }
    let group = groups.get(item.atomicityGroup)
    if (group === undefined) {
      group = []
      groups.set(item.atomicityGroup, group)
      results.push({ type: "changeset", id: item.atomicityGroup, success: true, responses: group })
    }
    group.push(toBatchResponse(item))
  }
  return results.map((r) => isChangesetResponse(r) ? changesetResponse(r.id, r.responses) : r)
}

const matchV4Json = (
  response: BatchResponseV4Json,
  operations: ReadonlyArray<PreparedOperation>
): ReadonlyArray<BatchOperationResponse> => {
  const byId = new Map<string, BatchResponseItemV4>()
  for (const item of response.responses) {
    if (byId.has(item.id)) parseFailure(`Duplicate response id "${item.id}" in V4 batch response`)
    byId.set(item.id, item)
  }
  const expected = operations.flatMap((op) => isChangeset(op) ? op.requests.map((r) => r.id) : [op.id])
  for (const id of byId.keys()) {
    if (!expected.includes(id)) parseFailure(`V4 batch response contains unknown response id "${id}"`)
  }
  checkCount(expected.length, response.responses)
  const results: Array<BatchOperationResponse> = []
  for (const op of operations) {
    if (isChangeset(op)) {
      const responses = op.requests.flatMap((r) => {
        const item = byId.get(r.id)
        return item === undefined ? [] : [toBatchResponse(item)]
      })
      if (responses.length > 0) results.push(changesetResponse(op.id, responses))
    } else {
      const item = byId.get(op.id)
      if (item !== undefined) results.push(toBatchResponse(item))
    }
  }
  return results
}

/**
 * Parse a V4 JSON batch response.
 *
 * With `operations`, responses are matched to the requests by id and returned
 * in request order (changesets as `BatchChangesetResponse` with the
 * changeset id); the response count is validated. Without `operations`,
 * responses keep the server's order and responses sharing an
 * `atomicityGroup` are grouped at the position of the group's first response.
 *
 * Throws `ParseError` when the response does not match the operations.
 *
 * @since 1.0.0
 * @category parsing
 */
export const parseBatchResponseV4Json = (
  response: BatchResponseV4Json,
  operations?: ReadonlyArray<BatchOperation>
): ReadonlyArray<BatchOperationResponse> =>
  operations === undefined ? groupV4Json(response) : matchV4Json(response, prepareOperations(operations))

// ============================================================================
// Batch Execution
// ============================================================================

/**
 * Options for batch execution.
 *
 * @since 1.0.0
 * @category models
 */
export interface BatchExecutionOptions {
  /** Continue processing on error (V4 only, sends `Prefer: odata.continue-on-error`) */
  readonly continueOnError?: boolean | undefined
}

const tryParse = <A>(message: string, f: () => A): Effect.Effect<A, ParseError> =>
  Effect.try({
    try: f,
    catch: (cause) => cause instanceof ParseError ? cause : new ParseError({ message, cause })
  })

const prepare = (operations: ReadonlyArray<BatchOperation>): Effect.Effect<
  ReadonlyArray<PreparedOperation>,
  ODataError
> =>
  operations.length === 0
    ? Effect.fail(new ODataError({ message: "A batch must contain at least one operation" }))
    : Effect.try({
      try: () => prepareOperations(operations),
      catch: (cause) =>
        cause instanceof ODataError ? cause : new ODataError({ message: "Invalid batch request", cause })
    })

const batchRequest = (
  config: ODataClientConfigService,
  options: BatchExecutionOptions | undefined
): HttpClientRequest.HttpClientRequest => {
  // `$batch` is always a POST, so tunneling never changes it; the inner
  // requests are not visible to proxies and keep their own methods.
  const request = makeWriteRequest(config, "POST", "$batch")
  return options?.continueOnError
    ? HttpClientRequest.setHeader(request, "Prefer", "odata.continue-on-error")
    : request
}

const responseBoundary = (response: HttpClientResponse.HttpClientResponse, text: string): string => {
  const fromHeader = extractBoundary(response.headers["content-type"] ?? "")
  if (fromHeader !== undefined) return fromHeader
  const sniffed = /^\s*--([^\r\n]+?)[ \t]*\r?\n/.exec(text)
  return sniffed?.[1] ?? parseFailure("Batch response has no multipart boundary")
}

const executeMultipart = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  operations: ReadonlyArray<BatchOperation>,
  version: ODataVersion,
  options: BatchExecutionOptions | undefined
) =>
  Effect.gen(function*() {
    const prepared = yield* prepare(operations)
    const { body, boundary } = serializeMultipart(prepared, config.servicePath)
    const request = batchRequest(config, options).pipe(
      HttpClientRequest.setHeader("Accept", "multipart/mixed"),
      HttpClientRequest.bodyText(body, `multipart/mixed; boundary=${boundary}`)
    )
    const response = yield* makeODataHttpClient(config, client, version).execute(request)
    const text = yield* response.text
    return yield* tryParse("Failed to parse batch response", () =>
      matchMultipart(parseMultipartResponse(text, responseBoundary(response, text)), prepared))
  })

/**
 * Execute an OData V2 batch request (multipart/mixed).
 *
 * The `$batch` URL is resolved against the service root (with `sap-client`
 * when configured). Fails with `ODataError` / `SapError` (with `status` and
 * `responseBody`) when the `$batch` request itself fails, with `ODataError`
 * for invalid input (empty batch, duplicate ids, CR/LF in headers), and with
 * `ParseError` when the response cannot be parsed or matched to the requests.
 * Failures of individual requests are reported in the returned responses; use
 * `getFailedResponses` and `batchResponseError` to inspect them.
 *
 * @since 1.0.0
 * @category execution
 */
export const executeBatchV2 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  operations: ReadonlyArray<BatchOperation>
): Effect.Effect<ReadonlyArray<BatchOperationResponse>, ParseError | SapError | ODataError> =>
  executeMultipart(client, config, operations, "V2", undefined).pipe(catchODataError("Batch request failed"))

/**
 * Execute an OData V4 batch request using the JSON format.
 *
 * Responses are returned in request order (see `parseBatchResponseV4Json`).
 * Errors as for `executeBatchV2`, except that error payloads are read in the
 * OData V4 format (no `SapError`).
 *
 * @since 1.0.0
 * @category execution
 */
export const executeBatchV4Json = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  operations: ReadonlyArray<BatchOperation>,
  options?: BatchExecutionOptions
): Effect.Effect<ReadonlyArray<BatchOperationResponse>, ParseError | ODataError> =>
  Effect.gen(function*() {
    const prepared = yield* prepare(operations)
    const payload: BatchRequestV4Json = {
      requests: prepared.flatMap((op) =>
        isChangeset(op) ? op.requests.map((r) => toJsonItem(r, op.id)) : [toJsonItem(op, undefined)]
      )
    }
    const request = batchRequest(config, options).pipe(
      HttpClientRequest.setHeader("Accept", "application/json"),
      HttpClientRequest.bodyText(JSON.stringify(payload), "application/json")
    )
    const response = yield* makeODataHttpClient(config, client, "V4").execute(request)
    const decoded = yield* decodeJsonBody(response, BatchResponseV4JsonSchema, "Failed to parse V4 batch response body")
    return yield* tryParse("Failed to parse V4 batch response", () => matchV4Json(decoded, prepared))
  }).pipe(catchODataV4Error("V4 batch request failed"))

/**
 * Execute an OData V4 batch request using the multipart/mixed format.
 *
 * Every request part carries a `Content-ID`; the outer request carries
 * `OData-Version: 4.0`. Errors as for `executeBatchV4Json`.
 *
 * @since 1.0.0
 * @category execution
 */
export const executeBatchV4Multipart = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  operations: ReadonlyArray<BatchOperation>,
  options?: BatchExecutionOptions
): Effect.Effect<ReadonlyArray<BatchOperationResponse>, ParseError | ODataError> =>
  executeMultipart(client, config, operations, "V4", options).pipe(catchODataV4Error("V4 batch request failed"))

// ============================================================================
// Helper Functions
// ============================================================================

const flattenResponse = (response: BatchOperationResponse): ReadonlyArray<BatchResponse> =>
  isChangesetResponse(response) ? response.responses : [response]

/**
 * Find a response by request id (also inside changesets).
 *
 * @since 1.0.0
 * @category utils
 */
export const findResponseById = (
  responses: ReadonlyArray<BatchOperationResponse>,
  requestId: string
): BatchResponse | undefined => responses.flatMap(flattenResponse).find((r) => r.id === requestId)

/**
 * Check if all responses in a batch were successful.
 *
 * Returns `false` for an empty list: a batch always contains at least one
 * operation (the execute functions reject empty batches), so an empty
 * response list means nothing was processed.
 *
 * @since 1.0.0
 * @category utils
 */
export const isBatchSuccessful = (responses: ReadonlyArray<BatchOperationResponse>): boolean =>
  responses.length > 0 &&
  responses.every((r) => isChangesetResponse(r) ? r.success : isSuccessStatus(r.status))

/**
 * Get all failed responses from a batch.
 *
 * @since 1.0.0
 * @category utils
 */
export const getFailedResponses = (
  responses: ReadonlyArray<BatchOperationResponse>
): ReadonlyArray<BatchResponse> => responses.flatMap(flattenResponse).filter((r) => !isSuccessStatus(r.status))

/**
 * Build the error for a failed batch response part: an SAP error payload
 * becomes `SapError`, an OData V4 error payload an `ODataError` with `code`
 * and `details`; `status` and `responseBody` are always set.
 *
 * @since 1.4.0
 * @category utils
 */
export const batchResponseError = (
  response: BatchResponse,
  options?: { readonly message?: string | undefined; readonly sapErrors?: boolean | undefined }
): ODataError | SapError =>
  errorFromResponseBody(options?.message ?? `Batch request "${response.id}" failed`, {
    status: response.status,
    responseBody: response.body === null || response.body === undefined
      ? undefined
      : typeof response.body === "string"
      ? response.body
      : JSON.stringify(response.body),
    sapErrors: options?.sapErrors
  })

/**
 * Type-safe extraction of response body.
 *
 * @since 1.0.0
 * @category utils
 */
export const extractResponseBody = <A, I, R>(
  response: BatchResponse,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, ParseError, R> =>
  Schema.decodeUnknownEffect(schema)(response.body).pipe(
    Effect.mapError(
      (error) => new ParseError({ message: "Failed to parse batch response body", cause: error })
    )
  )

/**
 * Type-safe extraction of V2 response body (unwraps { d: ... }).
 *
 * @since 1.0.0
 * @category utils
 */
export const extractResponseBodyV2 = <A, I, R>(
  response: BatchResponse,
  schema: Schema.Codec<A, I, R>
): Effect.Effect<A, ParseError, R> => {
  const wrappedSchema = Schema.Struct({ d: schema })
  return Schema.decodeUnknownEffect(wrappedSchema)(response.body).pipe(
    Effect.map((data) => data.d),
    Effect.mapError(
      (error) => new ParseError({ message: "Failed to parse V2 batch response body", cause: error })
    )
  )
}
