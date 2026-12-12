/**
 * OData Media Entity Support.
 *
 * Provides functionality for working with OData media entities (binary content).
 * Supports both V2 and V4 media handling.
 *
 * Paths are relative to the service root (a leading `/` is stripped); absolute
 * URLs are requested as-is. Requests go through the shared OData client
 * pipeline: `sap-client` is added when configured, and PUT/DELETE are tunneled
 * through POST (`X-HTTP-Method`) when `useTunneling` is set.
 *
 * Errors: failed requests produce `ODataError` (V2: `SapError` for SAP Gateway
 * error payloads) carrying the HTTP `status` and `responseBody`; undecodable
 * response bodies produce `ParseError`.
 *
 * @since 1.0.0
 */
import * as Effect from "effect/Effect"
import { type HttpClient, type HttpClientError, HttpClientRequest, type HttpClientResponse } from "effect/http"
import * as Schema from "effect/Schema"
import type * as Stream from "effect/Stream"
import type { ODataClientConfigService } from "./Config.js"
import { catchODataError, catchODataV4Error, type ODataError, type ParseError, type SapError } from "./Errors.js"
import {
  applyIfMatch,
  decodeJsonBody,
  makeODataHttpClient,
  makeWriteRequest,
  type ODataVersion
} from "./internal/client.js"

// ============================================================================
// Media Types
// ============================================================================

/**
 * Supported media content types.
 *
 * @since 1.0.0
 * @category models
 */
export type MediaContentType =
  | "application/octet-stream"
  | "application/pdf"
  | "image/jpeg"
  | "image/png"
  | "image/gif"
  | "text/plain"
  | "text/csv"
  | "application/json"
  | "application/xml"
  | (string & {})

/**
 * Options for media download operations.
 *
 * @since 1.0.0
 * @category models
 */
export interface MediaDownloadOptions {
  /** Expected content type, sent as `Accept` (defaults to `*\/*`) */
  readonly contentType?: MediaContentType | undefined
  /** Custom headers to include */
  readonly headers?: Record<string, string> | undefined
}

/**
 * Options for media upload operations.
 *
 * @since 1.0.0
 * @category models
 */
export interface MediaUploadOptions {
  /** Content type of the uploaded media */
  readonly contentType: MediaContentType
  /** Custom headers to include (applied last, so they override the generated ones) */
  readonly headers?: Record<string, string> | undefined
  /**
   * File name of the uploaded media. V2 sends it as a percent-encoded `Slug`
   * header (RFC 5023); V4 as `Content-Disposition` (RFC 6266, with
   * `filename*=UTF-8''…` for non-ASCII names).
   */
  readonly slug?: string | undefined
  /** Content-ID header */
  readonly contentId?: string | undefined
}

/**
 * Options for media update operations. `slug` and `contentId` are ignored.
 *
 * @since 1.4.0
 * @category models
 */
export interface MediaUpdateOptions extends MediaUploadOptions {
  /** ETag for optimistic concurrency, sent as `If-Match` */
  readonly etag?: string | undefined
  /** Send `If-Match: *` (overrides `etag`) */
  readonly forceUpdate?: boolean | undefined
}

/**
 * Result of a media download operation.
 *
 * @since 1.0.0
 * @category models
 */
export interface MediaDownloadResult {
  /** The binary content as Uint8Array */
  readonly data: Uint8Array
  /** Content type from response */
  readonly contentType: string
  /** Content length if available */
  readonly contentLength: number | undefined
  /** ETag for concurrency control */
  readonly etag: string | undefined
}

/**
 * Result of a media download as stream.
 *
 * @since 1.0.0
 * @category models
 */
export interface MediaStreamResult {
  /** The binary content as a Stream */
  readonly stream: Stream.Stream<Uint8Array, HttpClientError.HttpClientError>
  /** Content type from response */
  readonly contentType: string
  /** Content length if available */
  readonly contentLength: number | undefined
  /** ETag for concurrency control */
  readonly etag: string | undefined
}

// ============================================================================
// Header encoding
// ============================================================================

const hex = (byte: number): string => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`

/**
 * Encode a `Slug` header value (RFC 5023 §9.7): UTF-8 bytes outside printable
 * ASCII, and `%` itself, are percent-encoded.
 *
 * @since 1.4.0
 * @category utils
 */
export const encodeSlug = (slug: string): string =>
  Array.from(
    new TextEncoder().encode(slug),
    (byte) => byte >= 0x20 && byte <= 0x7e && byte !== 0x25 ? String.fromCharCode(byte) : hex(byte)
  ).join("")

const ATTR_CHAR = /[A-Za-z0-9!#$&+\-.^_`|~]/

/**
 * Build a `Content-Disposition: attachment` header value for a file name
 * (RFC 6266). Printable ASCII names are sent as a quoted string with `\` and
 * `"` escaped; other names additionally get `filename*=UTF-8''…` (RFC 5987)
 * with an ASCII fallback in `filename`.
 *
 * @since 1.4.0
 * @category utils
 */
export const contentDispositionAttachment = (filename: string): string => {
  const quote = (s: string) => `"${s.replace(/[\\"]/g, "\\$&")}"`
  if (/^[\x20-\x7e]*$/.test(filename)) return `attachment; filename=${quote(filename)}`
  const fallback = filename.replace(/[^\x20-\x7e]/gu, "_")
  const encoded = Array.from(new TextEncoder().encode(filename), (byte) => {
    const char = String.fromCharCode(byte)
    return byte < 0x80 && ATTR_CHAR.test(char) ? char : hex(byte)
  }).join("")
  return `attachment; filename=${quote(fallback)}; filename*=UTF-8''${encoded}`
}

// ============================================================================
// Shared implementation
// ============================================================================

const withHeaders = (
  request: HttpClientRequest.HttpClientRequest,
  headers: Record<string, string> | undefined
): HttpClientRequest.HttpClientRequest => headers ? HttpClientRequest.setHeaders(request, headers) : request

const responseMetadata = (response: HttpClientResponse.HttpClientResponse) => {
  const length = Number.parseInt(response.headers["content-length"] ?? "", 10)
  return {
    contentType: response.headers["content-type"] ?? "application/octet-stream",
    contentLength: Number.isNaN(length) ? undefined : length,
    etag: response.headers["etag"]
  }
}

const downloadRequest = (path: string, options: MediaDownloadOptions | undefined) =>
  withHeaders(
    HttpClientRequest.get(path).pipe(HttpClientRequest.setHeader("Accept", options?.contentType ?? "*/*")),
    options?.headers
  )

const download = (
  version: ODataVersion,
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  options: MediaDownloadOptions | undefined
) =>
  Effect.gen(function*() {
    const response = yield* makeODataHttpClient(config, client, version).execute(downloadRequest(path, options))
    const buffer = yield* response.arrayBuffer
    return { data: new Uint8Array(buffer), ...responseMetadata(response) } satisfies MediaDownloadResult
  })

const stream = (
  version: ODataVersion,
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  options: MediaDownloadOptions | undefined
) =>
  Effect.map(
    makeODataHttpClient(config, client, version).execute(downloadRequest(path, options)),
    (response): MediaStreamResult => ({ stream: response.stream, ...responseMetadata(response) })
  )

const upload = <A, I, R>(
  version: ODataVersion,
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  data: Uint8Array,
  options: MediaUploadOptions,
  responseSchema: Schema.Codec<A, I, R> | undefined
) =>
  Effect.gen(function*() {
    let request = HttpClientRequest.post(path).pipe(
      HttpClientRequest.setHeader("Accept", "application/json"),
      HttpClientRequest.bodyUint8Array(data, options.contentType)
    )
    if (options.slug !== undefined) {
      request = version === "V2"
        ? HttpClientRequest.setHeader(request, "Slug", encodeSlug(options.slug))
        : HttpClientRequest.setHeader(request, "Content-Disposition", contentDispositionAttachment(options.slug))
    }
    if (options.contentId !== undefined) {
      request = HttpClientRequest.setHeader(request, "Content-ID", options.contentId)
    }
    const response = yield* makeODataHttpClient(config, client, version).execute(
      withHeaders(request, options.headers)
    )
    if (responseSchema === undefined) return undefined
    if (version === "V4") {
      return yield* decodeJsonBody(response, responseSchema, "Failed to parse media upload response")
    }
    const result = yield* decodeJsonBody(
      response,
      Schema.Struct({ d: responseSchema }),
      "Failed to parse media upload response"
    )
    return result.d
  })

const update = (
  version: ODataVersion,
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  data: Uint8Array,
  options: MediaUpdateOptions
) => {
  const request = applyIfMatch(makeWriteRequest(config, "PUT", path), options).pipe(
    HttpClientRequest.bodyUint8Array(data, options.contentType)
  )
  return Effect.asVoid(makeODataHttpClient(config, client, version).execute(withHeaders(request, options.headers)))
}

const remove = (
  version: ODataVersion,
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  etag: string | undefined
) =>
  Effect.asVoid(
    makeODataHttpClient(config, client, version).execute(
      applyIfMatch(makeWriteRequest(config, "DELETE", path), { etag })
    )
  )

// ============================================================================
// V2 Media Operations
// ============================================================================

/**
 * Download media content from an OData V2 entity.
 *
 * @since 1.0.0
 * @category operations
 * @example
 * ```ts
 * const result = yield* getMediaV2(client, config, "Attachments('123')/$value")
 * console.log(result.contentType, result.data.length)
 * ```
 */
export const getMediaV2 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  options?: MediaDownloadOptions
): Effect.Effect<MediaDownloadResult, SapError | ODataError> =>
  download("V2", client, config, path, options).pipe(catchODataError("Media download failed"))

/**
 * Download media content as a stream from an OData V2 entity.
 *
 * @since 1.0.0
 * @category operations
 */
export const getMediaStreamV2 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  options?: MediaDownloadOptions
): Effect.Effect<MediaStreamResult, SapError | ODataError> =>
  stream("V2", client, config, path, options).pipe(catchODataError("Media stream failed"))

/**
 * Upload media content to an OData V2 entity (POST to the entity set).
 * When `responseSchema` is given the created entity is decoded from the
 * `{ d: … }` response.
 *
 * @since 1.0.0
 * @category operations
 * @example
 * ```ts
 * const result = yield* uploadMediaV2(
 *   client,
 *   config,
 *   "Attachments",
 *   new Uint8Array([...]),
 *   { contentType: "application/pdf", slug: "document.pdf" }
 * )
 * ```
 */
export const uploadMediaV2 = <A = void, I = never, R = never>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  data: Uint8Array,
  options: MediaUploadOptions,
  responseSchema?: Schema.Codec<A, I, R>
): Effect.Effect<A | void, ParseError | SapError | ODataError, R> =>
  upload("V2", client, config, path, data, options, responseSchema).pipe(catchODataError("Media upload failed"))

/**
 * Update media content of an existing OData V2 entity (PUT, tunneled when
 * `useTunneling` is set).
 *
 * @since 1.0.0
 * @category operations
 */
export const updateMediaV2 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  data: Uint8Array,
  options: MediaUpdateOptions
): Effect.Effect<void, SapError | ODataError> =>
  update("V2", client, config, path, data, options).pipe(catchODataError("Media update failed"))

/**
 * Delete media content from an OData V2 entity (DELETE, tunneled when
 * `useTunneling` is set).
 *
 * @since 1.0.0
 * @category operations
 */
export const deleteMediaV2 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  etag?: string
): Effect.Effect<void, SapError | ODataError> =>
  remove("V2", client, config, path, etag).pipe(catchODataError("Media delete failed"))

// ============================================================================
// V4 Media Operations
// ============================================================================

/**
 * Download media content from an OData V4 entity.
 *
 * @since 1.0.0
 * @category operations
 */
export const getMediaV4 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  options?: MediaDownloadOptions
): Effect.Effect<MediaDownloadResult, ODataError> =>
  download("V4", client, config, path, options).pipe(catchODataV4Error("V4 media download failed"))

/**
 * Download media content as a stream from an OData V4 entity.
 *
 * @since 1.0.0
 * @category operations
 */
export const getMediaStreamV4 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  options?: MediaDownloadOptions
): Effect.Effect<MediaStreamResult, ODataError> =>
  stream("V4", client, config, path, options).pipe(catchODataV4Error("V4 media stream failed"))

/**
 * Upload media content to an OData V4 entity (POST to the entity set).
 * When `responseSchema` is given the created entity is decoded from the
 * response body.
 *
 * @since 1.0.0
 * @category operations
 */
export const uploadMediaV4 = <A = void, I = never, R = never>(
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  data: Uint8Array,
  options: MediaUploadOptions,
  responseSchema?: Schema.Codec<A, I, R>
): Effect.Effect<A | void, ParseError | ODataError, R> =>
  upload("V4", client, config, path, data, options, responseSchema).pipe(catchODataV4Error("V4 media upload failed"))

/**
 * Update media content of an existing OData V4 entity (PUT, tunneled when
 * `useTunneling` is set).
 *
 * @since 1.0.0
 * @category operations
 */
export const updateMediaV4 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  data: Uint8Array,
  options: MediaUpdateOptions
): Effect.Effect<void, ODataError> =>
  update("V4", client, config, path, data, options).pipe(catchODataV4Error("V4 media update failed"))

/**
 * Delete media content from an OData V4 entity (DELETE, tunneled when
 * `useTunneling` is set).
 *
 * @since 1.0.0
 * @category operations
 */
export const deleteMediaV4 = (
  client: HttpClient.HttpClient,
  config: ODataClientConfigService,
  path: string,
  etag?: string
): Effect.Effect<void, ODataError> =>
  remove("V4", client, config, path, etag).pipe(catchODataV4Error("V4 media delete failed"))

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Build a media value path ($value suffix).
 *
 * @since 1.0.0
 * @category utils
 */
export const buildMediaValuePath = (entityPath: string): string =>
  entityPath.endsWith("/$value") ? entityPath : `${entityPath}/$value`

/**
 * Build a media property path for a specific property.
 *
 * @since 1.0.0
 * @category utils
 */
export const buildMediaPropertyPath = (entityPath: string, propertyName: string): string =>
  `${entityPath}/${propertyName}/$value`

/**
 * Check if a content type is binary.
 *
 * @since 1.0.0
 * @category utils
 */
export const isBinaryContentType = (contentType: string): boolean => {
  const binaryTypes = [
    "application/octet-stream",
    "application/pdf",
    "application/zip",
    "application/gzip",
    "application/x-tar",
    "image/",
    "audio/",
    "video/",
    "application/vnd.ms-",
    "application/vnd.openxmlformats-"
  ]
  return binaryTypes.some((type) => contentType.startsWith(type) || contentType.includes(type))
}

/**
 * Get file extension from content type.
 *
 * @since 1.0.0
 * @category utils
 */
export const getExtensionFromContentType = (contentType: string): string | undefined => {
  const extensionMap: Record<string, string> = {
    "application/pdf": "pdf",
    "application/json": "json",
    "application/xml": "xml",
    "text/plain": "txt",
    "text/csv": "csv",
    "text/html": "html",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "application/zip": "zip",
    "application/gzip": "gz",
    "application/vnd.ms-excel": "xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "application/vnd.ms-word": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx"
  }
  return extensionMap[contentType.split(";")[0].trim()]
}

/**
 * Get content type from file extension.
 *
 * @since 1.0.0
 * @category utils
 */
export const getContentTypeFromExtension = (extension: string): MediaContentType => {
  const contentTypeMap: Record<string, MediaContentType> = {
    pdf: "application/pdf",
    json: "application/json",
    xml: "application/xml",
    txt: "text/plain",
    csv: "text/csv",
    html: "text/html",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    svg: "image/svg+xml",
    zip: "application/zip",
    gz: "application/gzip",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    doc: "application/vnd.ms-word",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  }
  return contentTypeMap[extension.toLowerCase().replace(".", "")] ?? "application/octet-stream"
}
