/**
 * Effect-wrapped XML parser for OData metadata.
 *
 * @since 1.0.0
 */
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { parseStringPromise } from "xml2js"
import type { ODataEdmxModel } from "./EdmxSchema.js"

/**
 * Error thrown when XML parsing fails.
 *
 * @since 1.0.0
 * @category errors
 */
export class XmlParseError extends Schema.TaggedError<XmlParseError>()("XmlParseError", {
  message: Schema.String,
  cause: Schema.Unknown
}) {}

/**
 * Canonical prefixes for the namespaces the digester reads, keyed by namespace URI.
 * An empty prefix means "unprefixed" (the EDM elements themselves).
 */
const CANONICAL_PREFIXES: Record<string, string> = {
  // EDMX wrapper
  "http://schemas.microsoft.com/ado/2007/06/edmx": "edmx",
  "http://docs.oasis-open.org/odata/ns/edmx": "edmx",
  // EDM (CSDL) schema elements
  "http://schemas.microsoft.com/ado/2006/04/edm": "",
  "http://schemas.microsoft.com/ado/2007/05/edm": "",
  "http://schemas.microsoft.com/ado/2008/01/edm": "",
  "http://schemas.microsoft.com/ado/2008/09/edm": "",
  "http://schemas.microsoft.com/ado/2009/11/edm": "",
  "http://docs.oasis-open.org/odata/ns/edm": "",
  // OData V2 metadata attributes (m:HttpMethod, m:DataServiceVersion, ...)
  "http://schemas.microsoft.com/ado/2007/08/dataservices/metadata": "m",
  // SAP annotations (sap:creatable, ...)
  "http://www.sap.com/Protocols/SAPData": "sap"
}

type XmlNode = { [key: string]: unknown }

const isNode = (value: unknown): value is XmlNode => typeof value === "object" && value !== null

const declarations = (node: unknown, inherited: ReadonlyMap<string, string>): ReadonlyMap<string, string> => {
  if (!isNode(node) || !isNode(node.$)) return inherited
  const scope = new Map(inherited)
  for (const [name, value] of Object.entries(node.$)) {
    if (typeof value !== "string") continue
    if (name === "xmlns") scope.set("", value)
    else if (name.startsWith("xmlns:")) scope.set(name.slice(6), value)
  }
  return scope
}

const rename = (qualified: string, scope: ReadonlyMap<string, string>, isAttribute: boolean): string => {
  const colon = qualified.indexOf(":")
  // Unprefixed attributes have no namespace; unprefixed elements use the default namespace.
  if (colon < 0 && isAttribute) return qualified
  const prefix = colon < 0 ? "" : qualified.slice(0, colon)
  if (prefix === "xmlns") return qualified
  const uri = scope.get(prefix)
  const canonical = uri === undefined ? undefined : CANONICAL_PREFIXES[uri]
  if (canonical === undefined) return qualified
  const local = colon < 0 ? qualified : qualified.slice(colon + 1)
  return canonical === "" ? local : `${canonical}:${local}`
}

/**
 * Rewrite the children and attributes of an element so that the prefixes used by
 * the digester depend on namespace URIs, not on the prefixes a particular document
 * declares. Names in unknown namespaces keep their original prefix.
 */
const canonicalize = (node: XmlNode, scope: ReadonlyMap<string, string>): XmlNode => {
  const result: XmlNode = {}
  for (const [key, value] of Object.entries(node)) {
    if (key === "$" && isNode(value)) {
      result.$ = Object.fromEntries(Object.entries(value).map(([name, v]) => [rename(name, scope, true), v]))
    } else if (key === "_" || key === "$" || !Array.isArray(value)) {
      result[key] = value
    } else {
      // Children of one element name may be declared with different prefixes,
      // so group them by their canonical name individually.
      for (const child of value) {
        const childScope = declarations(child, scope)
        const name = rename(key, childScope, false)
        const existing = Array.isArray(result[name]) ? result[name] as Array<unknown> : []
        result[name] = [...existing, isNode(child) ? canonicalize(child, childScope) : child]
      }
    }
  }
  return result
}

/**
 * Parse OData metadata XML content into a structured object.
 *
 * Namespace prefixes are resolved by URI, so documents using other prefixes
 * than `edmx:`, `m:` or `sap:` (or a default EDMX namespace) parse identically.
 *
 * @since 1.0.0
 * @category parsing
 */
export const parseODataMetadata = (
  xmlContent: string
): Effect.Effect<ODataEdmxModel, XmlParseError> =>
  Effect.tryPromise({
    try: async () => {
      const parsed: unknown = await parseStringPromise(xmlContent, {
        explicitArray: true,
        attrkey: "$",
        charkey: "_"
      })
      if (!isNode(parsed)) throw new Error("Empty XML document")
      // The root element is not wrapped in an array by xml2js.
      const [[rootName, root]] = Object.entries(parsed)
      const canonical = canonicalize({ [rootName]: [root] }, new Map([["xml", "http://www.w3.org/XML/1998/namespace"]]))
      return Object.fromEntries(
        Object.entries(canonical).map(([name, value]) => [name, Array.isArray(value) ? value[0] : value])
      ) as unknown as ODataEdmxModel
    },
    catch: (error) =>
      new XmlParseError({
        message: "Failed to parse OData metadata XML",
        cause: error
      })
  })
