/**
 * Allocation of unique, valid identifiers for generated code.
 *
 * The digester resolves every generated top-level identifier through a scope
 * once, so all generators share one table of final names. A preferred name is
 * kept whenever it is a valid identifier that is not reserved and not yet
 * taken; otherwise the next candidate is tried, and finally deterministic
 * `_`, `_2`, `_3`, ... suffixes.
 *
 * @since 1.4.0
 */
import { isIdentifierName } from "../generator/NamingHelper.js"

/**
 * ECMAScript reserved words and names that cannot be declared in strict-mode modules.
 *
 * @since 1.4.0
 * @category naming
 */
export const RESERVED_WORDS: ReadonlySet<string> = new Set([
  "arguments",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "eval",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "null",
  "package",
  "private",
  "protected",
  "public",
  "return",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield"
])

/**
 * Names that cannot be used for types, plus global types referenced by generated code.
 *
 * @since 1.4.0
 * @category naming
 */
export const RESERVED_TYPE_NAMES: ReadonlySet<string> = new Set([
  "any",
  "bigint",
  "boolean",
  "never",
  "number",
  "object",
  "string",
  "symbol",
  "undefined",
  "unknown",
  "Partial",
  "ReadonlyArray"
])

/**
 * Identifiers that generated API modules (models, services, operations, query
 * models) import or declare themselves. Generated names never use them.
 *
 * @since 1.4.0
 * @category naming
 */
export const GENERATED_API_NAMES: ReadonlySet<string> = new Set([
  // effect
  "BigDecimal",
  "DateTime",
  "Duration",
  "Effect",
  "HttpBody",
  "HttpClient",
  "HttpClientError",
  "Schema",
  "SchemaGetter",
  // @odata-effect/odata-effect
  "Client",
  "OData",
  "ODataClientConfig",
  "ODataOps",
  "ODataSchema",
  "ODataV4",
  "ODataUrlFormat",
  "crud",
  "readCollection",
  "readOne",
  "createQueryBuilder",
  "QueryBuilder",
  "StringPath",
  "NumberPath",
  "BooleanPath",
  "DateTimePath",
  "DurationPath",
  "Int64Path",
  "BigDecimalPath",
  "EntityPath",
  "CollectionPath",
  // generated declarations and facades
  "CrudError",
  "CrudContext",
  "CrudService",
  "OperationsError",
  "OperationsContext",
  "Operations",
  "BoundPath",
  "v2NavigationCollection",
  "flagsEnum"
])

/**
 * Identifiers that the generated path builders module imports or declares.
 *
 * @since 1.4.0
 * @category naming
 */
export const GENERATED_PATH_NAMES: ReadonlySet<string> = new Set([
  "Effect",
  "Schema",
  "OData",
  "ODataV4",
  "ODataUrlFormat",
  "toPromise",
  "Path",
  "PathWithQueryOptions",
  "PathInput",
  "resolvePathInput",
  "mergeQueryOptions",
  "byKey",
  "withQueryOptions",
  "fetchCollection",
  "fetchOne"
])

/**
 * A set of allocated identifiers.
 *
 * @since 1.4.0
 * @category naming
 */
export class NameScope {
  private readonly used = new Set<string>()

  constructor(private readonly reserved: ReadonlySet<string>) {}

  /**
   * Whether a name is a valid identifier that is neither reserved nor taken.
   */
  isFree(name: string, isType = false): boolean {
    return isIdentifierName(name) && !RESERVED_WORDS.has(name) && !this.reserved.has(name) &&
      !(isType && RESERVED_TYPE_NAMES.has(name)) && !this.used.has(name)
  }

  /**
   * Allocate a family of names derived from one base name. The first
   * candidate base whose derived names are all free wins; when no candidate
   * fits, the preferred base gets an `_`, `_2`, `_3`, ... suffix.
   *
   * @param candidates Bases in order of preference (the first is the preferred one).
   * @param derive All names derived from a base. Entries whose key starts with
   *   an upper-case `T:` marker are type names, e.g. `{ "T:model": base }`.
   */
  claim<T extends { readonly [key: string]: string | undefined }>(
    candidates: ReadonlyArray<string>,
    derive: (base: string) => T
  ): T {
    const preferred = candidates[0]
    const entries = (names: T) =>
      Object.entries(names).filter((entry): entry is [string, string] => entry[1] !== undefined)
    const fits = (base: string): T | undefined => {
      const names = derive(base)
      const values = entries(names)
      if (new Set(values.map(([, name]) => name)).size !== values.length) return undefined
      return values.every(([key, name]) => this.isFree(name, key.startsWith("T:"))) ? names : undefined
    }
    const take = (names: T): T => {
      for (const [, name] of entries(names)) this.used.add(name)
      return names
    }
    for (const candidate of new Set(candidates)) {
      const names = fits(candidate)
      if (names) return take(names)
    }
    for (let suffix = 1;; suffix++) {
      const names = fits(suffix === 1 ? `${preferred}_` : `${preferred}_${suffix}`)
      if (names) return take(names)
    }
  }

  /**
   * Allocate a single name.
   */
  claimOne(candidates: ReadonlyArray<string>, isType = false): string {
    const key = isType ? "T:name" : "name"
    return this.claim(candidates, (base) => ({ [key]: base }))[key]!
  }
}
