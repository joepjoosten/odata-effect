/**
 * Shared helpers for writing generated modules: protocol-specific runtime
 * identifiers, import computation and module resolution.
 *
 * @since 1.4.0
 */
import type { DataModel } from "../model/DataModel.js"
import type { ODataVersion } from "../parser/EdmxSchema.js"
import { formatRelativeImport } from "./NamingHelper.js"

/**
 * Runtime modules and identifiers that differ between OData V2 and V4.
 *
 * @since 1.4.0
 * @category models
 */
export interface VersionConfig {
  readonly version: ODataVersion
  /** Client module name, both as `@odata-effect/odata-effect` export and subpath. */
  readonly clientModule: "OData" | "ODataV4"
  readonly crudModule: "Crud" | "CrudV4"
  readonly queryOptionsType: "ODataQueryOptions" | "ODataV4QueryOptions"
  readonly requestOptionsType: "ODataRequestOptions" | "ODataV4RequestOptions"
  readonly buildEntityPath: "buildEntityPath" | "buildEntityPathV4"
  readonly clientErrorType: "ODataClientError" | "ODataV4ClientError"
  readonly clientDependenciesType: "ODataClientDependencies" | "ODataV4ClientDependencies"
}

const V2: VersionConfig = {
  version: "V2",
  clientModule: "OData",
  crudModule: "Crud",
  queryOptionsType: "ODataQueryOptions",
  requestOptionsType: "ODataRequestOptions",
  buildEntityPath: "buildEntityPath",
  clientErrorType: "ODataClientError",
  clientDependenciesType: "ODataClientDependencies"
}

const V4: VersionConfig = {
  version: "V4",
  clientModule: "ODataV4",
  crudModule: "CrudV4",
  queryOptionsType: "ODataV4QueryOptions",
  requestOptionsType: "ODataV4RequestOptions",
  buildEntityPath: "buildEntityPathV4",
  clientErrorType: "ODataV4ClientError",
  clientDependenciesType: "ODataV4ClientDependencies"
}

/**
 * Get the runtime identifiers for a protocol version.
 *
 * @since 1.4.0
 * @category models
 */
export const versionConfig = (version: ODataVersion): VersionConfig => version === "V4" ? V4 : V2

/**
 * Options shared by all module generators.
 *
 * @since 1.4.0
 * @category models
 */
export interface ModuleOptions {
  /** Add .js extensions to relative imports for ESM compatibility. */
  readonly esmExtensions: boolean
  /**
   * Module (file name without extension) that exports the schemas of a type,
   * by fully qualified name. Defaults to the `Models` facade.
   */
  readonly modelModule?: ((fqName: string) => string) | undefined
}

/**
 * A namespace import that is added only when the generated code uses it.
 *
 * @since 1.4.0
 * @category models
 */
export interface NamespaceImport {
  readonly name: string
  readonly from: string
  /** Use `import type` (the namespace only appears in type positions). */
  readonly typeOnly?: boolean
  /** Import a named export (`import { name } from`) instead of a namespace. */
  readonly named?: boolean
}

/** Remove comments and string literals, so that only code is scanned for identifiers. */
const codeOnly = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, "\"\"")

/**
 * Whether generated code references an identifier (outside comments, strings,
 * member accesses and object keys).
 *
 * @since 1.4.0
 * @category imports
 */
export const usesName = (body: string, name: string): boolean =>
  new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])(?!\\s*\\??:)`).test(codeOnly(body))

/**
 * Render the namespace imports that a generated module body uses.
 *
 * @since 1.4.0
 * @category imports
 */
export const namespaceImports = (body: string, imports: ReadonlyArray<NamespaceImport>): Array<string> => {
  // Named imports from the same module (and of the same kind) share one statement,
  // rendered at the position of the first of them.
  const statements: Array<
    { readonly from: string; readonly typeOnly: boolean; readonly names?: Array<string>; readonly namespace?: string }
  > = []
  for (const { from, name, named, typeOnly = false } of imports) {
    if (!usesName(body, name)) continue
    const group = named
      ? statements.find((statement) => statement.names && statement.from === from && statement.typeOnly === typeOnly)
      : undefined
    if (group) group.names!.push(name)
    else statements.push(named ? { from, typeOnly, names: [name] } : { from, typeOnly, namespace: name })
  }
  return statements.map(({ from, names, namespace, typeOnly }) =>
    `import ${typeOnly ? "type " : ""}${names ? `{ ${names.join(", ")} }` : `* as ${namespace}`} from "${from}"`
  )
}

/**
 * Collects references to generated model symbols and renders their imports,
 * grouped by the module that declares them.
 *
 * @since 1.4.0
 * @category imports
 */
export class ModelImports {
  private readonly symbols = new Map<string, { module: string; typeOnly: boolean }>()

  constructor(private readonly options: ModuleOptions) {}

  /** Reference a symbol declared in the models of the type `fqName`. */
  add(name: string, fqName: string, typeOnly = false): string {
    const module = this.options.modelModule?.(fqName) ?? "Models"
    const existing = this.symbols.get(name)
    this.symbols.set(name, { module, typeOnly: typeOnly && (existing?.typeOnly ?? true) })
    return name
  }

  /** Render the collected imports, or only those not declared in `except`. */
  render(except?: (module: string) => boolean): Array<string> {
    const byModule = new Map<string, Array<string>>()
    for (const [name, { module, typeOnly }] of [...this.symbols].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
      if (except?.(module)) continue
      byModule.set(module, [...(byModule.get(module) ?? []), typeOnly ? `type ${name}` : name])
    }
    return [...byModule].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([module, names]) => {
      const allTypes = names.every((name) => name.startsWith("type "))
      const list = allTypes ? names.map((name) => name.slice(5)) : names
      return `import ${allTypes ? "type " : ""}{ ${list.join(", ")} } from "${
        formatRelativeImport(module, this.options.esmExtensions)
      }"`
    })
  }
}

/**
 * Look up a structured or enum type of the model by fully qualified name.
 *
 * @since 1.4.0
 * @category models
 */
export const findType = (dataModel: DataModel, fqName: string) =>
  dataModel.entityTypes.get(fqName) ?? dataModel.complexTypes.get(fqName) ?? dataModel.enumTypes.get(fqName)

/**
 * Standard module header.
 *
 * @since 1.4.0
 * @category formatting
 */
export const header = (description: string): Array<string> => [
  `/**`,
  ` * ${description}`,
  ` * Generated by odata-effect-gen.`,
  ` *`,
  ` * @since 1.0.0`,
  ` */`
]

/**
 * A JavaScript string literal.
 *
 * @since 1.4.0
 * @category formatting
 */
export const str = (value: string): string => JSON.stringify(value)
