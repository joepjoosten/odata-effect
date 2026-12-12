/**
 * Shared OData URL value formatting for V2 and V4.
 *
 * Used by QueryBuilder (for $filter expressions), Operations (for function
 * parameters) and entity paths (for keys). Ensures consistent formatting of
 * values in OData URLs.
 *
 * Formatting helpers throw an `InvalidLiteralError` when a value cannot be
 * represented as a literal of the requested EDM type.
 *
 * @since 1.0.0
 */
import * as BigDecimal from "effect/BigDecimal"
import * as DateTime from "effect/DateTime"
import * as Duration from "effect/Duration"
import { InvalidLiteralError } from "./Errors.js"
import { formatIsoDuration } from "./internal/duration.js"
import { Int64 } from "./ODataSchema.js"

// ============================================================================
// URL Value Types
// ============================================================================

/**
 * Values that can be formatted for OData URLs.
 *
 * @since 1.0.0
 * @category models
 */
export type UrlValue =
  | string
  | number
  | boolean
  | Date
  | DateTime.DateTime
  | Duration.Duration
  | Int64
  | BigDecimal.BigDecimal
  | null

/**
 * Declared protocol and EDM type used when serializing literals.
 *
 * @since 1.3.0
 * @category models
 */
export interface LiteralOptions {
  readonly version: "V2" | "V4"
  readonly edmType?: string | undefined
}

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/
const INTEGER_PATTERN = /^[+-]?\d+$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/
const TIME_OF_DAY_PATTERN = /^\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/

const invalid = (message: string, value: unknown): never => {
  throw new InvalidLiteralError({ message, value })
}

const formatNumber = (value: number): string => {
  if (Number.isNaN(value)) return "NaN"
  if (value === Infinity) return "INF"
  if (value === -Infinity) return "-INF"
  return String(value)
}

const isoOf = (value: Date | DateTime.DateTime): string => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) invalid("Invalid Date", value)
    return value.toISOString()
  }
  return DateTime.isZoned(value) ? DateTime.formatIsoOffset(value) : DateTime.formatIso(value)
}

const stripOffset = (iso: string): string => iso.replace(/(?:Z|[+-]\d{2}:\d{2})$/, "")

// ============================================================================
// V2 URL Formatting
// ============================================================================

/**
 * Format a value for an OData V2 URL (filters, function parameters, keys),
 * inferring the EDM type from the JavaScript value.
 *
 * V2 URL formatting rules (from the OData V2 spec):
 * - Edm.String: quoted → 'value'
 * - Edm.Int64: suffix "L" → 123L
 * - Edm.Decimal: suffix "M" → 12.22M
 * - Edm.Guid: prefix "guid" → guid'xxx...' (use `formatTypedUrlValue`)
 * - Edm.Time: prefix "time" → time'PT12H59M10S'
 * - Edm.DateTime: prefix "datetime" → datetime'2022-12-31T23:59:59'
 * - Edm.DateTimeOffset: prefix "datetimeoffset" → datetimeoffset'2022-12-31T23:59:59Z'
 *
 * @since 1.0.0
 * @category V2
 */
export const formatV2UrlValue = (value: UrlValue): string => {
  if (value === null) return "null"
  if (typeof value === "string") return `'${escapeString(value)}'`
  if (typeof value === "number") return formatNumber(value)
  if (typeof value === "boolean") return String(value)
  if (value instanceof Date) return `datetime'${stripOffset(isoOf(value))}'`
  if (DateTime.isDateTime(value)) {
    return DateTime.isZoned(value)
      ? `datetimeoffset'${DateTime.formatIsoOffset(value)}'`
      : `datetime'${stripOffset(DateTime.formatIso(value))}'`
  }
  if (Duration.isDuration(value)) return `time'${formatIsoDuration(value)}'`
  if (Int64.isInt64(value)) return `${Int64.format(value)}L`
  if (BigDecimal.isBigDecimal(value)) return `${BigDecimal.format(value)}M`
  return String(value)
}

/**
 * Format a GUID value for OData V2 URL.
 *
 * @since 1.0.0
 * @category V2
 */
export const formatV2Guid = (value: string): string => {
  if (!GUID_PATTERN.test(value)) invalid("Invalid Edm.Guid literal", value)
  return `guid'${value}'`
}

// ============================================================================
// V4 URL Formatting
// ============================================================================

/**
 * Format a value for an OData V4 URL (filters, function parameters, keys),
 * inferring the EDM type from the JavaScript value.
 *
 * V4 URL formatting rules:
 * - Edm.String: quoted → 'value'
 * - Edm.Int64 / Edm.Decimal: plain literal → 123 / 12.22
 * - Edm.Duration: duration'PT12H59M10S'
 * - Edm.DateTimeOffset: literal → 2022-12-31T23:59:59Z
 * - Edm.Date: literal → 2022-12-31 (use `formatTypedUrlValue`)
 *
 * @since 1.0.0
 * @category V4
 */
export const formatV4UrlValue = (value: UrlValue): string => {
  if (value === null) return "null"
  if (typeof value === "string") return `'${escapeString(value)}'`
  if (typeof value === "number") return formatNumber(value)
  if (typeof value === "boolean") return String(value)
  if (value instanceof Date || DateTime.isDateTime(value)) return isoOf(value)
  if (Duration.isDuration(value)) return `duration'${formatIsoDuration(value)}'`
  if (Int64.isInt64(value)) return Int64.format(value)
  if (BigDecimal.isBigDecimal(value)) return BigDecimal.format(value)
  return String(value)
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Escape a string for use in an OData string literal.
 * Single quotes are escaped by doubling them.
 *
 * @since 1.0.0
 * @category utils
 */
export const escapeString = (value: string): string => value.replace(/'/g, "''")

/**
 * URL encode a string value (for query parameters).
 *
 * @since 1.0.0
 * @category utils
 */
export const encodeUrlValue = (value: string): string => encodeURIComponent(value)

/**
 * Percent-encode a formatted literal for use in a URL path segment or query
 * parameter value. Also encodes `!`, `(`, `)` and `*`, which
 * `encodeURIComponent` leaves alone but which are significant in OData URLs,
 * and leaves `:` readable.
 *
 * @since 1.4.0
 * @category utils
 */
export const encodeLiteral = (literal: string): string =>
  encodeURIComponent(literal)
    .replace(/%3A/g, ":") // ":" is legal in path segments and query values; keep literals readable
    .replace(/[!()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

const NUMERIC_SUFFIX_V2: Record<string, string> = {
  "Edm.Decimal": "M",
  "Edm.Int64": "L",
  "Edm.Single": "f",
  "Edm.Double": "d"
}

const NUMERIC_TYPES = new Set([
  "Edm.Byte",
  "Edm.SByte",
  "Edm.Int16",
  "Edm.Int32",
  "Edm.Int64",
  "Edm.Single",
  "Edm.Double",
  "Edm.Decimal"
])

const formatTypedNumeric = (value: UrlValue, edmType: string, version: "V2" | "V4"): string => {
  let text: string
  if (typeof value === "number") {
    text = formatNumber(value)
  } else if (typeof value === "string") {
    const pattern = edmType === "Edm.Int64" || edmType.endsWith("Byte") || edmType.startsWith("Edm.Int")
      ? INTEGER_PATTERN
      : NUMBER_PATTERN
    if (!pattern.test(value.trim())) invalid(`Invalid ${edmType} literal`, value)
    text = value.trim()
  } else if (Int64.isInt64(value)) {
    text = Int64.format(value)
  } else if (BigDecimal.isBigDecimal(value)) {
    text = BigDecimal.format(value)
  } else {
    return invalid(`Invalid ${edmType} literal`, value)
  }
  return version === "V2" ? `${text}${NUMERIC_SUFFIX_V2[edmType] ?? ""}` : text
}

const formatTypedDateTime = (value: UrlValue, edmType: string, version: "V2" | "V4"): string => {
  let iso: string
  if (value instanceof Date || DateTime.isDateTime(value)) {
    iso = isoOf(value)
  } else if (typeof value === "string" && DATE_TIME_PATTERN.test(value)) {
    iso = value
  } else {
    return invalid(`Invalid ${edmType} literal`, value)
  }
  if (version === "V4") return iso
  return edmType === "Edm.DateTime" ? `datetime'${stripOffset(iso)}'` : `datetimeoffset'${iso}'`
}

/**
 * Format a literal using the declared EDM type rather than guessing solely
 * from its JavaScript value.
 *
 * Without options the value is formatted for OData V4 with its type inferred
 * from the JavaScript value.
 *
 * @since 1.3.0
 * @category utils
 */
export const formatTypedUrlValue = (value: UrlValue, options?: LiteralOptions): string => {
  const version = options?.version ?? "V4"
  const edmType = options?.edmType
  if (value === null) return "null"

  if (edmType === "Edm.Guid") {
    if (typeof value !== "string" || !GUID_PATTERN.test(value)) return invalid("Invalid Edm.Guid literal", value)
    return version === "V2" ? `guid'${value}'` : value
  }
  if (edmType !== undefined && NUMERIC_TYPES.has(edmType)) {
    return formatTypedNumeric(value, edmType, version)
  }
  if (edmType === "Edm.DateTime" || edmType === "Edm.DateTimeOffset") {
    return formatTypedDateTime(value, edmType, version)
  }
  if (edmType === "Edm.Date") {
    if (typeof value === "string") {
      if (!DATE_PATTERN.test(value)) invalid("Invalid Edm.Date literal", value)
      return value
    }
    if (value instanceof Date || DateTime.isDateTime(value)) return isoOf(value).slice(0, 10)
    return invalid("Invalid Edm.Date literal", value)
  }
  if (edmType === "Edm.TimeOfDay") {
    if (typeof value !== "string" || !TIME_OF_DAY_PATTERN.test(value)) {
      return invalid("Invalid Edm.TimeOfDay literal", value)
    }
    return value
  }
  if (edmType === "Edm.Time" || edmType === "Edm.Duration") {
    if (!Duration.isDuration(value)) return invalid(`Invalid ${edmType} literal`, value)
    return version === "V2" ? `time'${formatIsoDuration(value)}'` : `duration'${formatIsoDuration(value)}'`
  }
  if (edmType === "Edm.String" && typeof value === "string") {
    return `'${escapeString(value)}'`
  }
  if (version === "V4" && edmType !== undefined && !edmType.startsWith("Edm.") && typeof value === "string") {
    // Enumeration member: Namespace.EnumType'Member'
    return `${edmType}'${escapeString(value)}'`
  }
  return version === "V2" ? formatV2UrlValue(value) : formatV4UrlValue(value)
}

// ============================================================================
// Entity Keys
// ============================================================================

/**
 * A single entity key property value.
 *
 * @since 1.4.0
 * @category models
 */
export type EntityKeyValue =
  | string
  | number
  | boolean
  | Date
  | DateTime.DateTime
  | Duration.Duration
  | Int64
  | BigDecimal.BigDecimal

/**
 * An entity key: a single value, or an object of key property name → value
 * (required for composite keys).
 *
 * @since 1.4.0
 * @category models
 */
export type EntityKey = EntityKeyValue | { readonly [key: string]: EntityKeyValue }

/**
 * How to serialize an entity key.
 *
 * @since 1.4.0
 * @category models
 */
export interface EntityKeyOptions {
  /** Protocol version; defaults to V2. */
  readonly version?: "V2" | "V4" | undefined
  /**
   * EDM type of each key property (e.g. `{ ID: "Edm.Guid" }`). Needed for
   * types that cannot be inferred from the JavaScript value, such as
   * `Edm.Guid` or `Edm.Int64` given as a number.
   */
  readonly keyTypes?: Readonly<Record<string, string>> | undefined
}

/**
 * Whether a key is a key-property record rather than a single key value.
 *
 * @since 1.4.0
 * @category utils
 */
export const isEntityKeyRecord = (id: EntityKey): id is { readonly [key: string]: EntityKeyValue } =>
  typeof id === "object" && id !== null && !(id instanceof Date) && !DateTime.isDateTime(id) &&
  !Duration.isDuration(id) && !Int64.isInt64(id) && !BigDecimal.isBigDecimal(id)

/**
 * Serialize an entity key with OData literal formatting and URL encoding.
 *
 * - `"abc"` → `'abc'`, `42` → `42`
 * - `{ ID: "abc" }` → `'abc'` (single key properties are written without the name)
 * - `{ A: 1, B: "x" }` → `A=1,B='x'`
 * - With `keyTypes: { ID: "Edm.Guid" }`: V2 → `guid'…'`, V4 → bare GUID
 *
 * @since 1.3.0
 * @category utils
 */
export const formatEntityKey = (id: EntityKey, options?: EntityKeyOptions): string => {
  const version = options?.version ?? "V2"
  const keyTypes = options?.keyTypes ?? {}
  const format = (value: EntityKeyValue, edmType: string | undefined): string =>
    encodeLiteral(formatTypedUrlValue(value, { version, edmType }))

  if (!isEntityKeyRecord(id)) {
    const types = Object.values(keyTypes)
    return format(id, types.length === 1 ? types[0] : undefined)
  }
  const entries = Object.entries(id)
  if (entries.length === 0) invalid("Entity key must have at least one property", id)
  if (entries.length === 1) return format(entries[0][1], keyTypes[entries[0][0]])
  return entries.map(([key, value]) => `${encodeURIComponent(key)}=${format(value, keyTypes[key])}`).join(",")
}
