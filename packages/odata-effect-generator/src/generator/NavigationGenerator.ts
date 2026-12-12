/**
 * Generator for type-safe, tree-shakable navigation path builders.
 *
 * Generates branded path types and navigation functions that can be composed
 * with pipe() for type-safe OData path construction.
 *
 * @example
 * ```typescript
 * import { pipe } from "effect"
 * import { People, byKey, trips, planItems, asFlight } from "./PathBuilders"
 *
 * const path = pipe(
 *   People,
 *   byKey("russellwhyte"),
 *   trips,
 *   byKey(0),
 *   planItems,
 *   asFlight
 * )
 * ```
 *
 * @since 1.0.0
 */
import type { DataModel, EntityTypeModel } from "../model/DataModel.js"
import { header, ModelImports, type ModuleOptions, str, versionConfig } from "./ModuleWriter.js"
import { formatObjectKey } from "./NamingHelper.js"
import { keyTypesLiteral } from "./ServiceFnGenerator.js"

/**
 * Get the path builders module name.
 *
 * @since 1.0.0
 * @category naming
 */
export const getPathBuildersModuleName = (): string => "PathBuilders"

/**
 * Generated navigation file.
 *
 * @since 1.0.0
 * @category types
 */
export interface GeneratedNavigationFile {
  readonly fileName: string
  readonly content: string
}

/**
 * Result of navigation generation.
 *
 * @since 1.0.0
 * @category types
 */
export interface NavigationGenerationResult {
  readonly navigationFiles: ReadonlyArray<GeneratedNavigationFile>
}

/**
 * Options for navigation generation.
 *
 * @since 1.0.0
 * @category types
 */
export type NavigationGeneratorOptions = ModuleOptions

/**
 * Generate navigation builders.
 *
 * @since 1.0.0
 * @category generation
 */
export const generateNavigations = (
  dataModel: DataModel,
  options: NavigationGeneratorOptions
): NavigationGenerationResult => ({
  navigationFiles: [{
    fileName: `${getPathBuildersModuleName()}.ts`,
    content: generatePathBuildersFile(dataModel, options)
  }]
})

const doc = (...text: Array<string>): Array<string> => [`/**`, ...text.map((t) => t ? ` * ${t}` : ` *`), ` */`]

/** The root-most ancestor, whose collection paths accept every derived type. */
const rootType = (entityType: EntityTypeModel, dataModel: DataModel): EntityTypeModel => {
  let current = entityType
  const seen = new Set<string>()
  while (current.baseType && !seen.has(current.fqName)) {
    seen.add(current.fqName)
    const base = dataModel.entityTypes.get(current.baseType)
    if (!base) break
    current = base
  }
  return current
}

const generatePathBuildersFile = (dataModel: DataModel, options: ModuleOptions): string => {
  const config = versionConfig(dataModel.version)
  const ns = config.clientModule
  const queryOptions = `${ns}.${config.queryOptionsType}`
  // Model types are imported under path-scope aliases: entity set roots may
  // use the same names as entity types.
  const aliases = new ModelImports(options)
  const model = (entityType: EntityTypeModel): string => {
    aliases.add(`${entityType.name} as ${entityType.pathNames.model}`, entityType.fqName, true)
    return entityType.pathNames.model
  }

  const lines: Array<string> = [
    `// ============================================================================`,
    `// Path Types`,
    `// ============================================================================`,
    ``,
    ...doc(
      `Branded path type that tracks the entity type and whether it's a collection.`,
      `This enables type-safe navigation - you can only navigate to properties`,
      `that exist on the current entity type.`,
      ``,
      `@since 1.0.0`,
      `@category types`
    ),
    `export type Path<TEntity, IsCollection extends boolean = false> = string & {`,
    `  readonly _entity: TEntity`,
    `  readonly _collection: IsCollection`,
    `}`,
    ``,
    ...doc(
      `A path bundled with query options so options can participate in pipe() chains.`,
      ``,
      `@since 1.0.0`,
      `@category types`
    ),
    `export interface PathWithQueryOptions<TEntity, IsCollection extends boolean = false> {`,
    `  readonly path: Path<TEntity, IsCollection>`,
    `  readonly options: ${queryOptions}`,
    `}`,
    ``,
    ...doc(`Input accepted by terminal operations.`, ``, `@since 1.0.0`, `@category types`),
    `export type PathInput<TEntity, IsCollection extends boolean = false> =`,
    `  | Path<TEntity, IsCollection>`,
    `  | PathWithQueryOptions<TEntity, IsCollection>`,
    ``,
    `const resolvePathInput = <T, IsCollection extends boolean>(`,
    `  input: PathInput<T, IsCollection>`,
    `): { readonly path: Path<T, IsCollection>; readonly options?: ${queryOptions} } =>`,
    `  typeof input === "string" ? { path: input } : input`,
    ``,
    `const mergeQueryOptions = (`,
    `  left: ${queryOptions} | undefined,`,
    `  right: ${queryOptions} | undefined`,
    `): ${queryOptions} | undefined =>`,
    `  left === undefined ? right : right === undefined ? left : { ...left, ...right }`,
    ``,
    `// ============================================================================`,
    `// Roots (entity sets and singletons)`,
    `// ============================================================================`,
    ``
  ]

  for (const entitySet of dataModel.entitySets.values()) {
    const entityType = dataModel.entityTypes.get(entitySet.entityTypeFqName)
    if (!entityType) continue
    const type = `Path<${model(entityType)}, true>`
    lines.push(
      ...doc(`Root path for ${entitySet.name} entity set.`, ``, `@since 1.0.0`, `@category entity-sets`),
      `export const ${entitySet.names.pathRoot}: ${type} = ${str(entitySet.name)} as ${type}`,
      ``
    )
  }
  for (const singleton of dataModel.singletons.values()) {
    const entityType = dataModel.entityTypes.get(singleton.typeFqName)
    if (!entityType) continue
    const type = `Path<${model(entityType)}, false>`
    lines.push(
      ...doc(`Root path for the ${singleton.name} singleton.`, ``, `@since 1.4.0`, `@category singletons`),
      `export const ${singleton.names.pathRoot}: ${type} = ${str(singleton.name)} as ${type}`,
      ``
    )
  }

  lines.push(
    `// ============================================================================`,
    `// Key Access`,
    `// ============================================================================`,
    ``,
    ...doc(
      `Navigate to a specific entity by key.`,
      `Works on any collection path. The key literal is inferred from the`,
      `JavaScript value (\`"a"\` → \`'a'\`, \`1\` → \`1\`); use the typed`,
      `\`by<Entity>Key\` functions for keys such as GUIDs, dates or Int64.`,
      ``,
      `@example`,
      `\`\`\`typescript`,
      `pipe(People, byKey("russellwhyte"))  // Path<PersonModel, false>`,
      `\`\`\``,
      ``,
      `@since 1.0.0`,
      `@category navigation`
    ),
    `export const byKey = (key: string | number) =>`,
    `  <T>(base: Path<T, true>): Path<T, false> =>`,
    `    ${ns}.${config.buildEntityPath}(base, key) as Path<T, false>`,
    ``
  )

  for (const entityType of dataModel.entityTypes.values()) {
    const fn = entityType.pathNames.byKey
    if (!fn || entityType.keys.length === 0) continue
    const alias = model(entityType)
    const field = (name: string) => `${alias}[${str(name)}]`
    const idType = entityType.keys.length === 1
      ? `${field(entityType.keys[0].name)} | { readonly ${formatObjectKey(entityType.keys[0].name)}: ${
        field(entityType.keys[0].name)
      } }`
      : `{ ${entityType.keys.map((k) => `readonly ${formatObjectKey(k.name)}: ${field(k.name)}`).join("; ")} }`
    const key = entityType.keys.length === 1
      ? `{ ${formatObjectKey(entityType.keys[0].odataName)}: ODataUrlFormat.isEntityKeyRecord(id) ? id[${
        str(entityType.keys[0].name)
      }] : id }`
      : `{ ${entityType.keys.map((k) => `${formatObjectKey(k.odataName)}: id[${str(k.name)}]`).join(", ")} }`
    lines.push(
      ...doc(
        `Navigate to a ${entityType.odataName} by key, formatting the key with its EDM types.`,
        `Throws an \`InvalidLiteralError\` for malformed keys (for example an invalid GUID).`,
        ``,
        `@since 1.4.0`,
        `@category navigation`
      ),
      `export const ${fn} = (id: ${idType}) =>`,
      `  (base: Path<${alias}, true>): Path<${alias}, false> =>`,
      `    ${ns}.${config.buildEntityPath}(base, ${key}, { keyTypes: ${
        keyTypesLiteral(entityType)
      } }) as Path<${alias}, false>`,
      ``
    )
  }

  lines.push(
    ...doc(
      `Attach query options to a path while keeping terminal operations pipeable.`,
      ``,
      `@example`,
      `\`\`\`typescript`,
      `const trips = yield* pipe(`,
      `  People,`,
      `  byKey("russellwhyte"),`,
      `  trips,`,
      `  withQueryOptions({ $filter: "budget gt 1000" }),`,
      `  fetchCollection(Trip)`,
      `)`,
      `\`\`\``,
      ``,
      `@since 1.0.0`,
      `@category navigation`
    ),
    `export const withQueryOptions = (`,
    `  options: ${queryOptions}`,
    `) =>`,
    `  <T, IsCollection extends boolean>(path: Path<T, IsCollection>): PathWithQueryOptions<T, IsCollection> =>`,
    `    ({ path, options })`,
    ``,
    `// ============================================================================`,
    `// Navigation Properties`,
    `// ============================================================================`,
    ``
  )

  for (const entityType of dataModel.entityTypes.values()) {
    const base = entityType.baseType ? dataModel.entityTypes.get(entityType.baseType) : undefined
    const declared = entityType.navigationProperties.filter((navigation) =>
      navigation.pathFunction &&
      base?.navigationProperties.find((p) => p.odataName === navigation.odataName)?.pathFunction !==
        navigation.pathFunction
    )
    if (declared.length === 0) continue
    lines.push(`// From ${entityType.name}`)
    for (const navigation of declared) {
      const target = dataModel.entityTypes.get(navigation.targetFqName)!
      const result = `Path<${model(target)}, ${navigation.isCollection}>`
      lines.push(
        ...doc(
          `Navigate to ${navigation.odataName}${navigation.isCollection ? " collection" : ""}.`,
          ``,
          `@since 1.0.0`,
          `@category navigation`
        ),
        `export const ${navigation.pathFunction} = (base: Path<${model(entityType)}, false>): ${result} =>`,
        `  \`\${base}/${navigation.odataName}\` as ${result}`,
        ``
      )
    }
  }

  const casts = [...dataModel.entityTypes.values()].filter((entityType) => entityType.pathNames.cast)
  if (casts.length > 0) {
    lines.push(
      `// ============================================================================`,
      `// Type Casting (for entity inheritance)`,
      `// ============================================================================`,
      ``
    )
    for (const derived of casts) {
      const root = rootType(derived, dataModel)
      const result = `Path<${model(derived)}, true>`
      lines.push(
        ...doc(
          `Cast collection to ${derived.name} (filters to derived type).`,
          ``,
          `@since 1.0.0`,
          `@category casting`
        ),
        `export const ${derived.pathNames.cast} = (base: Path<${model(root)}, true>): ${result} =>`,
        `  \`\${base}/${derived.fqName}\` as ${result}`,
        ``
      )
    }
  }

  const clientError = `${ns}.${config.clientErrorType}`
  const dependencies = `${ns}.${config.clientDependenciesType}`
  lines.push(
    `// ============================================================================`,
    `// Terminal Operations (Effect-based)`,
    `// ============================================================================`,
    ``,
    ...doc(
      `Fetch a collection of entities at the given path (Effect-based).`,
      ``,
      `@example`,
      `\`\`\`typescript`,
      `const allPeople = yield* pipe(People, fetchCollection(Person))`,
      `\`\`\``,
      ``,
      `@since 1.0.0`,
      `@category operations`
    ),
    `export const fetchCollection = <T, I, R = never>(schema: Schema.Codec<T, I, R>, queryOptions?: ${queryOptions}) =>`,
    `  (input: PathInput<T, true>, pathOptions?: ${queryOptions}): Effect.Effect<ReadonlyArray<T>, ${clientError}, R | ${dependencies}> => {`,
    `    const resolved = resolvePathInput(input)`,
    `    return ${ns}.getCollection(resolved.path, schema, mergeQueryOptions(mergeQueryOptions(resolved.options, queryOptions), pathOptions))`,
    `  }`,
    ``,
    ...doc(
      `Fetch a single entity at the given path (Effect-based).`,
      ``,
      `@example`,
      `\`\`\`typescript`,
      `const person = yield* pipe(People, byKey("russell"), fetchOne(Person))`,
      `\`\`\``,
      ``,
      `@since 1.0.0`,
      `@category operations`
    ),
    `export const fetchOne = <T, I, R = never>(schema: Schema.Codec<T, I, R>, queryOptions?: ${queryOptions}) =>`,
    `  (input: PathInput<T, false>, pathOptions?: ${queryOptions}): Effect.Effect<T, ${clientError}, R | ${dependencies}> => {`,
    `    const resolved = resolvePathInput(input)`,
    `    return ${ns}.get(resolved.path, schema, mergeQueryOptions(mergeQueryOptions(resolved.options, queryOptions), pathOptions))`,
    `  }`,
    ``,
    `// ============================================================================`,
    `// Promise Conversion`,
    `// ============================================================================`,
    ``,
    ...doc(
      `Convert an Effect to a Promise. Use at the end of a pipe chain.`,
      ``,
      `@example`,
      `\`\`\`typescript`,
      `const myTrips = await pipe(People, byKey("russell"), trips, fetchCollection(Trip), toPromise(runtime))`,
      `\`\`\``,
      ``,
      `@since 1.0.0`,
      `@category operations`
    ),
    `export { toPromise }`,
    ``
  )

  const code = lines.join("\n")
  return [
    ...header("Type-safe, tree-shakable path builders for OData navigation."),
    ``,
    `import { ${ns} } from "@odata-effect/odata-effect"`,
    ...(code.includes("ODataUrlFormat.")
      ? [`import * as ODataUrlFormat from "@odata-effect/odata-effect/ODataUrlFormat"`]
      : []),
    `import { toPromise } from "@odata-effect/odata-effect-promise"`,
    `import type * as Effect from "effect/Effect"`,
    `import type * as Schema from "effect/Schema"`,
    ...aliases.render(),
    ``,
    code
  ].join("\n")
}
