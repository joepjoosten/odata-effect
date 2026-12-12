/**
 * Digester for converting parsed EDMX into a DataModel.
 * Supports both OData V2 and V4.
 *
 * @since 1.0.0
 */
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import {
  getClassName,
  getClassNameWithOverrides,
  getOperationNameWithOverrides,
  getOperationParameterNameWithOverrides,
  getPropertyNameWithOverrides,
  singularize,
  toCamelCase,
  toPascalCase,
  toValidIdentifier
} from "../generator/NamingHelper.js"
import type {
  ComplexTypeModel,
  DataModel,
  EntitySetModel,
  EntityTypeModel,
  EnumTypeModel,
  NavigationPropertyModel,
  OperationModel,
  OperationParameterModel,
  PropertyModel,
  SingletonModel,
  StructuredTypeNames,
  TypeMapping
} from "../model/DataModel.js"
import type { NamingOptions, NamingOverrides } from "../model/GeneratorConfig.js"
import { detectODataVersion } from "../parser/EdmxSchema.js"
import type {
  Association,
  ComplexType as EdmxComplexType,
  EntityContainer,
  EntityType as EdmxEntityType,
  EnumType as EdmxEnumType,
  NavigationProperty,
  NavigationPropertyV2,
  NavigationPropertyV4,
  ODataEdmxModel,
  ODataVersion,
  Operation,
  OperationParameter,
  Property,
  Schema as EdmxSchema
} from "../parser/EdmxSchema.js"
import { GENERATED_API_NAMES, GENERATED_PATH_NAMES, NameScope } from "./NameScope.js"
import {
  getComplexTypeMapping,
  getEnumTypeMapping,
  getPrimitiveTypeMapping,
  getSimpleTypeName,
  getUnknownTypeMapping,
  isPrimitiveType,
  parseODataType
} from "./TypeMapper.js"

/**
 * Error thrown during metadata digestion.
 *
 * @since 1.0.0
 * @category errors
 */
export class DigestError extends Schema.TaggedError<DigestError>()("DigestError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Unknown)
}) {}

/**
 * Options for metadata digestion.
 *
 * @since 1.4.0
 * @category models
 */
export interface DigestOptions {
  readonly naming?: NamingOptions | undefined
}

type TypeKind = "enum" | "complex" | "entity"

interface TypeDeclaration<K extends TypeKind, D> {
  readonly kind: K
  readonly fqName: string
  readonly namespace: string
  readonly declaration: D
  readonly order: number
}

type AnyTypeDeclaration =
  | TypeDeclaration<"enum", EdmxEnumType>
  | TypeDeclaration<"complex", EdmxComplexType>
  | TypeDeclaration<"entity", EdmxEntityType>

/**
 * Everything needed to resolve names and types across all schemas.
 */
interface DigestContext {
  readonly version: ODataVersion
  readonly mainNamespace: string
  readonly overrides: NamingOverrides | undefined
  readonly acronymAware: boolean
  readonly smartSingularize: boolean
  readonly aliases: ReadonlyMap<string, string>
  readonly typeDefinitions: ReadonlyMap<string, string>
  readonly associations: ReadonlyMap<string, Association>
  readonly types: ReadonlyMap<string, AnyTypeDeclaration>
  /** Final names of enum, complex and entity types, by fully qualified name. */
  readonly typeNames: Map<string, { readonly name: string; readonly names?: StructuredTypeNames }>
}

/**
 * Digest OData metadata into a DataModel.
 *
 * @since 1.0.0
 * @category digestion
 */
export const digestMetadata = (
  edmx: ODataEdmxModel,
  overrides?: NamingOverrides,
  options?: DigestOptions
): Effect.Effect<DataModel, DigestError> =>
  Effect.try({
    try: () => digest(edmx, overrides, options),
    catch: (error) =>
      new DigestError({
        message: error instanceof Error ? error.message : "Failed to digest metadata",
        cause: error
      })
  })

const digest = (edmx: ODataEdmxModel, overrides: NamingOverrides | undefined, options?: DigestOptions): DataModel => {
  const version = detectODataVersion(edmx)
  const schemas = edmx["edmx:Edmx"]["edmx:DataServices"]?.[0]?.Schema ?? []
  if (schemas.length === 0) {
    throw new Error("No schemas found in metadata")
  }

  const namespace = schemas[0].$.Namespace
  const containerSchema = schemas.find((schema) => schema.EntityContainer && schema.EntityContainer.length > 0)
  const entityContainer = containerSchema?.EntityContainer?.[0]
  const context = buildContext(version, namespace, schemas, overrides, options)

  // API scope: everything exported by models, services, operations and query models.
  const api = new NameScope(GENERATED_API_NAMES)
  // Path builder scope: everything declared by the path builders module.
  const paths = new NameScope(GENERATED_PATH_NAMES)

  const entitySetsByType = new Set(
    (entityContainer?.EntitySet ?? []).map((set) => qualify(set.$.EntityType, context))
  )
  allocateTypeNames(context, api, entitySetsByType)

  const enumTypes = new Map<string, EnumTypeModel>()
  const complexTypes = new Map<string, ComplexTypeModel>()
  const entityTypes = new Map<string, EntityTypeModel>()
  for (const type of context.types.values()) {
    if (type.kind === "enum") enumTypes.set(type.fqName, digestEnumType(type.declaration, type.fqName, context))
  }
  const structured = new Map<string, Omit<EntityTypeModel, "keys" | "pathNames"> & { keyNames?: Set<string> }>()
  for (const type of context.types.values()) {
    if (type.kind === "enum") continue
    structured.set(type.fqName, digestStructuredType(type, context))
  }
  const resolved = resolveInheritance(structured)
  for (const type of context.types.values()) {
    if (type.kind === "complex") {
      const { keyNames: _, ...model } = resolved.get(type.fqName)!
      complexTypes.set(type.fqName, model)
    }
  }

  const entitySets = new Map<string, EntitySetModel>()
  const singletons = new Map<string, SingletonModel>()
  if (entityContainer) {
    for (const model of digestEntitySets(entityContainer, context, api, paths)) entitySets.set(model.name, model)
    if (version === "V4") {
      for (const model of digestSingletons(entityContainer, context, api, paths)) singletons.set(model.name, model)
    }
  }

  // Path builder names are allocated after roots so roots keep their metadata names.
  const entityPathNames = allocateEntityPathNames(context, resolved, paths)
  for (const type of context.types.values()) {
    if (type.kind !== "entity") continue
    const { keyNames, ...model } = resolved.get(type.fqName)!
    const pathNames = entityPathNames.get(type.fqName)!
    entityTypes.set(type.fqName, {
      ...model,
      navigationProperties: model.navigationProperties.map((navigation) => {
        const pathFunction = pathNames.navigation.get(navigation.odataName)
        return pathFunction ? { ...navigation, pathFunction } : navigation
      }),
      pathNames: pathNames.names,
      keys: model.properties.filter((p) => keyNames?.has(p.odataName))
    })
  }

  const operations = digestOperations(schemas, entityContainer, context, api)

  return {
    version,
    namespace,
    serviceName: entityContainer?.$.Name ?? "ODataService",
    entityTypes,
    complexTypes,
    enumTypes,
    entitySets,
    singletons,
    operations
  }
}

// ============================================================================
// Context and qualified names
// ============================================================================

const buildContext = (
  version: ODataVersion,
  mainNamespace: string,
  schemas: ReadonlyArray<EdmxSchema>,
  overrides: NamingOverrides | undefined,
  options: DigestOptions | undefined
): DigestContext => {
  const aliases = new Map<string, string>()
  for (const schema of schemas) {
    if (schema.$.Alias) aliases.set(schema.$.Alias, schema.$.Namespace)
  }
  const partial = { aliases }
  const associations = new Map<string, Association>()
  const typeDefinitions = new Map<string, string>()
  const types = new Map<string, AnyTypeDeclaration>()
  let order = 0
  for (const schema of schemas) {
    const ns = schema.$.Namespace
    for (const association of schema.Association ?? []) associations.set(`${ns}.${association.$.Name}`, association)
    for (const definition of schema.TypeDefinition ?? []) {
      typeDefinitions.set(`${ns}.${definition.$.Name}`, qualify(definition.$.UnderlyingType, partial))
    }
    for (const declaration of schema.EnumType ?? []) {
      const fqName = `${ns}.${declaration.$.Name}`
      types.set(fqName, { kind: "enum", fqName, namespace: ns, declaration, order: order++ })
    }
    for (const declaration of schema.ComplexType ?? []) {
      const fqName = `${ns}.${declaration.$.Name}`
      types.set(fqName, { kind: "complex", fqName, namespace: ns, declaration, order: order++ })
    }
    for (const declaration of schema.EntityType ?? []) {
      const fqName = `${ns}.${declaration.$.Name}`
      types.set(fqName, { kind: "entity", fqName, namespace: ns, declaration, order: order++ })
    }
  }
  return {
    version,
    mainNamespace,
    overrides,
    acronymAware: options?.naming?.acronymAwareCamelCase === true,
    smartSingularize: options?.naming?.smartSingularize === true,
    aliases,
    typeDefinitions,
    associations,
    types,
    typeNames: new Map()
  }
}

/**
 * Replace a schema alias by its namespace in a qualified name, including the
 * element type of `Collection(...)`.
 */
const qualify = (name: string, context: Pick<DigestContext, "aliases">): string => {
  const collection = name.match(/^Collection\((.+)\)$/)
  if (collection) return `Collection(${qualify(collection[1], context)})`
  const dot = name.lastIndexOf(".")
  if (dot < 0) return name
  const namespace = context.aliases.get(name.slice(0, dot))
  return namespace ? `${namespace}.${name.slice(dot + 1)}` : name
}

/**
 * Resolve a declared type to its element type: aliases are replaced by
 * namespaces and type definitions by their underlying primitive type.
 */
const resolveType = (typeString: string, context: DigestContext): { edmType: string; isCollection: boolean } => {
  const { baseType, isCollection } = parseODataType(qualify(typeString, context))
  let edmType = baseType
  for (let depth = 0; depth < 8 && context.typeDefinitions.has(edmType); depth++) {
    edmType = context.typeDefinitions.get(edmType)!
  }
  return { edmType, isCollection }
}

const typeMappingFor = (edmType: string, context: DigestContext): TypeMapping => {
  if (isPrimitiveType(edmType)) return getPrimitiveTypeMapping(context.version, edmType)
  const type = context.types.get(edmType)
  const names = context.typeNames.get(edmType)
  if (!type || !names) return getUnknownTypeMapping()
  if (type.kind === "enum") return getEnumTypeMapping(names.name)
  return getComplexTypeMapping(names.name, names.names?.queryInterface)
}

// ============================================================================
// Naming
// ============================================================================

/** Apply PascalCase to the preferred base (as earlier releases did) but not to disambiguated bases. */
const derived = (base: string, preferred: string): string => {
  const pascal = toPascalCase(base)
  return base === preferred && !/^[0-9]/.test(pascal) ? pascal : base
}

const allocateTypeNames = (context: DigestContext, api: NameScope, typesWithSets: ReadonlySet<string>): void => {
  const candidates = (type: AnyTypeDeclaration): Array<string> => {
    const simple = getSimpleTypeName(type.fqName)
    const preferred = type.kind === "enum"
      ? getClassName(simple)
      : getClassNameWithOverrides(simple, type.kind, context.overrides)
    const raw = toValidIdentifier(simple)
    return [
      preferred,
      raw.charAt(0).toUpperCase() + raw.slice(1),
      getClassName(`${type.namespace.replace(/\./g, "_")}_${simple}`)
    ]
  }
  // Earlier claims keep their names: the main namespace first, then names that
  // need no case conversion (`FooBar` before `Foo_Bar`), then declaration order.
  const ordered = [...context.types.values()].sort((a, b) =>
    Number(a.namespace !== context.mainNamespace) - Number(b.namespace !== context.mainNamespace) ||
    Number(candidates(a)[0] !== getSimpleTypeName(a.fqName)) -
      Number(candidates(b)[0] !== getSimpleTypeName(b.fqName)) ||
    a.order - b.order
  )
  for (const type of ordered) {
    const typeCandidates = candidates(type)
    const preferred = typeCandidates[0]
    if (type.kind === "enum") {
      context.typeNames.set(type.fqName, { name: api.claimOne(typeCandidates, true) })
      continue
    }
    const hasKeys = type.kind === "entity" && hasKeyDeclaration(type.declaration, type.fqName, context)
    const claimed = api.claim(typeCandidates, (base) => {
      const pascal = derived(base, preferred)
      const names: Record<string, string> = {
        "T:name": base,
        "T:editable": `Editable${pascal}`,
        "T:queryInterface": `Q${pascal}`,
        queryInstance: `q${pascal}`
      }
      if (type.kind === "entity") {
        names["T:create"] = `Create${base}`
        names["T:partialEditable"] = `PartialEditable${pascal}`
        if (hasKeys) names["T:id"] = `${pascal}Id`
        if (typesWithSets.has(type.fqName)) {
          const camel = toCamelCase(base)
          names.queryFactory = `${base === preferred && !/^[0-9]/.test(camel) ? camel : base}Query`
        }
      }
      return names
    })
    const names: StructuredTypeNames = {
      editable: claimed["T:editable"],
      queryInterface: claimed["T:queryInterface"],
      queryInstance: claimed.queryInstance,
      ...(claimed["T:create"] ? { create: claimed["T:create"] } : {}),
      ...(claimed["T:partialEditable"] ? { partialEditable: claimed["T:partialEditable"] } : {}),
      ...(claimed["T:id"] ? { id: claimed["T:id"] } : {}),
      ...(claimed.queryFactory ? { queryFactory: claimed.queryFactory } : {})
    }
    context.typeNames.set(type.fqName, { name: claimed["T:name"], names })
  }
}

/** Whether an entity type declares or inherits a key. */
const hasKeyDeclaration = (declaration: EdmxEntityType, fqName: string, context: DigestContext): boolean => {
  const seen = new Set<string>([fqName])
  let current: EdmxEntityType | undefined = declaration
  while (current) {
    if (current.Key?.[0]?.PropertyRef?.length) return true
    const base: string | undefined = current.$.BaseType ? qualify(current.$.BaseType, context) : undefined
    if (!base || seen.has(base)) return false
    seen.add(base)
    const baseType = context.types.get(base)
    current = baseType?.kind === "entity" ? baseType.declaration : undefined
  }
  return false
}

/** Allocate member names unique within one structured type. */
const allocateMember = (used: Set<string>, preferred: string, odataName: string): string => {
  const raw = toValidIdentifier(odataName)
  const candidates = [preferred, raw.charAt(0).toLowerCase() + raw.slice(1)]
  for (const candidate of candidates) {
    if (!used.has(candidate)) {
      used.add(candidate)
      return candidate
    }
  }
  for (let suffix = 2;; suffix++) {
    const candidate = `${preferred}_${suffix}`
    if (!used.has(candidate)) {
      used.add(candidate)
      return candidate
    }
  }
}

// ============================================================================
// Types
// ============================================================================

const digestEnumType = (enumType: EdmxEnumType, fqName: string, context: DigestContext): EnumTypeModel => {
  let next = 0
  const members = (enumType.Member ?? []).map((member) => {
    const value = member.$.Value !== undefined ? parseInt(member.$.Value, 10) : next
    next = value + 1
    return { name: member.$.Name, value }
  })
  return {
    fqName,
    odataName: enumType.$.Name,
    name: context.typeNames.get(fqName)!.name,
    members,
    isFlags: enumType.$.IsFlags === "true"
  }
}

type StructuredDraft = Omit<EntityTypeModel, "keys" | "pathNames"> & { readonly keyNames?: Set<string> }

const digestStructuredType = (
  type: TypeDeclaration<"complex", EdmxComplexType> | TypeDeclaration<"entity", EdmxEntityType>,
  context: DigestContext
): StructuredDraft => {
  const odataName = type.declaration.$.Name
  const keyNames = type.kind === "entity"
    ? new Set((type.declaration.Key?.[0]?.PropertyRef ?? []).map((ref) => ref.$.Name))
    : undefined
  const names = context.typeNames.get(type.fqName)!
  const properties = (type.declaration.Property ?? []).map((p) =>
    digestProperty(p, keyNames ?? new Set(), odataName, type.kind, context)
  )
  const navigationProperties = (type.declaration.NavigationProperty ?? []).map((np) =>
    digestNavigationProperty(np, odataName, type.kind, context)
  )
  return {
    fqName: type.fqName,
    odataName,
    name: names.name,
    names: names.names!,
    properties,
    navigationProperties,
    ...(type.declaration.$.BaseType ? { baseType: qualify(type.declaration.$.BaseType, context) } : {}),
    ...(keyNames && keyNames.size > 0 ? { keyNames } : {})
  }
}

/**
 * Flatten inherited members so every generator consumes complete types, and
 * make member names unique within each type. Inherited members keep the names
 * allocated in their base type.
 */
const resolveInheritance = (types: ReadonlyMap<string, StructuredDraft>): Map<string, StructuredDraft> => {
  const resolved = new Map<string, StructuredDraft>()
  const resolving = new Set<string>()
  const visit = (fqName: string): StructuredDraft => {
    const done = resolved.get(fqName)
    if (done) return done
    const type = types.get(fqName)
    if (!type) throw new Error(`Unknown base type "${fqName}"`)
    if (resolving.has(fqName)) throw new Error(`Cyclic inheritance involving "${fqName}"`)
    resolving.add(fqName)
    const base = type.baseType ? visit(type.baseType) : undefined
    const used = new Set([...(base?.properties ?? []), ...(base?.navigationProperties ?? [])].map((m) => m.name))
    // Members whose name needs no case conversion beyond the first letter
    // (`FooBar` → `fooBar`) claim it before converted ones (`Foo_Bar` → `fooBar`).
    const own = [...type.properties, ...type.navigationProperties]
    const converted = (m: { readonly name: string; readonly odataName: string }) =>
      Number(m.name.toLowerCase() !== m.odataName.toLowerCase())
    const allocated = new Map(
      [...own].sort((a, b) => converted(a) - converted(b)).map((m) => [m, allocateMember(used, m.name, m.odataName)])
    )
    const properties = type.properties.map((p) => ({ ...p, name: allocated.get(p)! }))
    const navigationProperties = type.navigationProperties.map((n) => ({ ...n, name: allocated.get(n)! }))
    const all = {
      properties: [...(base?.properties ?? []), ...properties],
      navigationProperties: [...(base?.navigationProperties ?? []), ...navigationProperties]
    }
    const memberNames = [...all.properties, ...all.navigationProperties].map((p) => p.odataName)
    if (new Set(memberNames).size !== memberNames.length) {
      throw new Error(`Inherited member redeclared in "${fqName}"`)
    }
    const keyNames = type.keyNames ?? base?.keyNames
    const result: StructuredDraft = {
      ...type,
      ...all,
      properties: all.properties.map((p) => keyNames?.has(p.odataName) ? { ...p, isKey: true, isNullable: false } : p),
      ...(keyNames ? { keyNames } : {})
    }
    resolving.delete(fqName)
    resolved.set(fqName, result)
    return result
  }
  for (const fqName of types.keys()) visit(fqName)
  return resolved
}

const digestProperty = (
  property: Property,
  keyNames: ReadonlySet<string>,
  ownerTypeName: string,
  ownerTypeKind: "entity" | "complex",
  context: DigestContext
): PropertyModel => {
  const odataName = property.$.Name
  const { edmType, isCollection } = resolveType(property.$.Type, context)
  const isKey = keyNames.has(odataName)

  const annotationTrue = (term: string): boolean =>
    property.Annotation?.some((a) =>
      (a.$.Term === `Org.OData.Core.V1.${term}` || a.$.Term === `Core.${term}`) &&
      (a.$.Bool ?? a.Bool?.[0] ?? "true") === "true"
    ) ?? false
  const computed = annotationTrue("Computed")
  return {
    odataName,
    name: getPropertyNameWithOverrides(odataName, ownerTypeName, ownerTypeKind, context.overrides, {
      acronymAware: context.acronymAware
    }),
    odataType: property.$.Type,
    edmType,
    typeMapping: typeMappingFor(edmType, context),
    isCollection,
    isNullable: property.$.Nullable !== "false" && !isKey,
    isKey,
    isCreatable: property.$["sap:creatable"] !== "false" && !computed,
    isUpdatable: property.$["sap:updatable"] !== "false" && !computed && !annotationTrue("Immutable")
  }
}

const isV4NavigationProperty = (navProp: NavigationProperty): navProp is NavigationPropertyV4 => "Type" in navProp.$

const digestNavigationProperty = (
  navProp: NavigationProperty,
  ownerTypeName: string,
  ownerTypeKind: "entity" | "complex",
  context: DigestContext
): NavigationPropertyModel => {
  const odataName = navProp.$.Name
  const name = getPropertyNameWithOverrides(odataName, ownerTypeName, ownerTypeKind, context.overrides, {
    acronymAware: context.acronymAware
  })
  const target = (fqName: string) => {
    const targetName = context.typeNames.get(fqName)?.name
    if (!targetName) throw new Error(`Unknown navigation target "${fqName}" of ${ownerTypeName}.${odataName}`)
    return { targetType: targetName, targetFqName: fqName }
  }

  if (isV4NavigationProperty(navProp)) {
    const { edmType, isCollection } = resolveType(navProp.$.Type, context)
    return {
      odataName,
      name,
      ...target(edmType),
      isCollection,
      isNullable: !isCollection && navProp.$.Nullable !== "false"
    }
  }

  // V2 style navigation property (uses Relationship)
  const v2NavProp = navProp as NavigationPropertyV2
  const association = context.associations.get(qualify(v2NavProp.$.Relationship, context))
  const targetEnd = association?.End.find((end) => end.$.Role === v2NavProp.$.ToRole)
  if (!targetEnd) {
    throw new Error(`Unknown association end "${v2NavProp.$.Relationship}/${v2NavProp.$.ToRole}" of ${odataName}`)
  }
  return {
    odataName,
    name,
    ...target(qualify(targetEnd.$.Type, context)),
    isCollection: targetEnd.$.Multiplicity === "*",
    isNullable: true
  }
}

// ============================================================================
// Entity container
// ============================================================================

const digestEntitySets = (
  container: EntityContainer,
  context: DigestContext,
  api: NameScope,
  paths: NameScope
): Array<EntitySetModel> => {
  const sets = (container.EntitySet ?? []).map((set, order) => ({ set, order }))
  const singular = (name: string) => toPascalCase(singularize(name, context.smartSingularize))
  // Sets named in the singular claim their service name before plural sets.
  const ordered = [...sets].sort((a, b) =>
    Number(singular(a.set.$.Name) !== a.set.$.Name) - Number(singular(b.set.$.Name) !== b.set.$.Name) ||
    a.order - b.order
  )
  const models = new Map<number, EntitySetModel>()
  for (const { order, set } of ordered) {
    const entityTypeFqName = qualify(set.$.EntityType, context)
    const type = context.types.get(entityTypeFqName)
    if (type?.kind !== "entity") {
      throw new Error(`Unknown entity type "${set.$.EntityType}" of entity set ${set.$.Name}`)
    }
    const hasKeys = hasKeyDeclaration(type.declaration, entityTypeFqName, context)
    const preferred = singular(set.$.Name)
    const names = api.claim([preferred, toPascalCase(set.$.Name)], (base) => ({
      service: `${base}Service`,
      getAll: `getAll${base}`,
      getAllWithSchema: `getAll${base}WithSchema`,
      create: `create${base}`,
      ...(hasKeys
        ? {
          getById: `getById${base}`,
          getByIdWithSchema: `getById${base}WithSchema`,
          update: `update${base}`,
          delete: `delete${base}`
        }
        : {})
    }))
    models.set(order, {
      name: set.$.Name,
      entityTypeFqName,
      entityTypeName: context.typeNames.get(entityTypeFqName)!.name,
      names: { ...names, pathRoot: "" }
    })
  }
  // Path roots keep the entity set names unless they are not usable identifiers.
  return [...models.keys()].sort((a, b) => a - b).map((order) => {
    const model = models.get(order)!
    return { ...model, names: { ...model.names, pathRoot: paths.claimOne([model.name]) } }
  })
}

const digestSingletons = (
  container: EntityContainer,
  context: DigestContext,
  api: NameScope,
  paths: NameScope
): Array<SingletonModel> =>
  (container.Singleton ?? []).flatMap((singleton) => {
    const typeFqName = qualify(singleton.$.Type, context)
    const typeName = context.typeNames.get(typeFqName)
    if (context.types.get(typeFqName)?.kind !== "entity" || !typeName) return []
    const names = api.claim([toPascalCase(singleton.$.Name)], (base) => ({
      get: `get${base}`,
      getWithSchema: `get${base}WithSchema`,
      update: `update${base}`
    }))
    return [{
      name: singleton.$.Name,
      typeFqName,
      typeName: typeName.name,
      names: { ...names, pathRoot: paths.claimOne([singleton.$.Name]) }
    }]
  })

interface EntityPathNameAllocation {
  readonly names: EntityTypeModel["pathNames"]
  readonly navigation: ReadonlyMap<string, string>
}

const allocateEntityPathNames = (
  context: DigestContext,
  types: ReadonlyMap<string, StructuredDraft>,
  paths: NameScope
): Map<string, EntityPathNameAllocation> => {
  const entities = [...context.types.values()].filter((type) => type.kind === "entity").map((type) =>
    types.get(type.fqName)!
  )
  // Navigation functions: declared navigation properties only (derived types
  // reuse the base type's function). Names shared by several entity types are
  // qualified with the entity name.
  const declared = entities.flatMap((entity) => {
    const base = entity.baseType ? types.get(entity.baseType) : undefined
    return entity.navigationProperties
      .filter((navigation) => !base?.navigationProperties.some((p) => p.odataName === navigation.odataName))
      .map((navigation) => ({ entity, navigation }))
  })
  const sources = new Map<string, Set<string>>()
  for (const { entity, navigation } of declared) {
    sources.set(navigation.name, (sources.get(navigation.name) ?? new Set()).add(entity.fqName))
  }
  const navigation = new Map<string, Map<string, string>>()
  for (const { entity, navigation: nav } of declared) {
    const qualified = toCamelCase(`${entity.name}_${nav.name}`)
    const preferred = sources.get(nav.name)!.size > 1 ? qualified : toCamelCase(nav.name)
    const map = navigation.get(entity.fqName) ?? new Map<string, string>()
    map.set(nav.odataName, paths.claimOne([preferred, qualified]))
    navigation.set(entity.fqName, map)
  }
  // Inherited navigation properties use the function of the declaring type.
  const navigationFor = (entity: StructuredDraft): Map<string, string> => {
    const own = new Map(navigation.get(entity.fqName) ?? [])
    const base = entity.baseType ? types.get(entity.baseType) : undefined
    if (base) { for (const [odataName, fn] of navigationFor(base)) if (!own.has(odataName)) own.set(odataName, fn) }
    return own
  }

  const casts = new Map<string, string>()
  for (const entity of entities) {
    if (entity.baseType) casts.set(entity.fqName, paths.claimOne([`as${entity.name}`]))
  }
  const byKeys = new Map<string, string>()
  for (const entity of entities) {
    if (entity.keyNames) byKeys.set(entity.fqName, paths.claimOne([`by${entity.name}Key`]))
  }
  const result = new Map<string, EntityPathNameAllocation>()
  for (const entity of entities) {
    const byKey = byKeys.get(entity.fqName)
    const cast = casts.get(entity.fqName)
    result.set(entity.fqName, {
      names: {
        model: paths.claimOne([`${entity.name}Model`], true),
        ...(byKey ? { byKey } : {}),
        ...(cast ? { cast } : {})
      },
      navigation: navigationFor(entity)
    })
  }
  return result
}

// ============================================================================
// Operations
// ============================================================================

const digestParameter = (
  parameter: OperationParameter,
  operationName: string,
  context: DigestContext
): OperationParameterModel => {
  const { edmType, isCollection } = resolveType(parameter.$.Type, context)
  return {
    name: getOperationParameterNameWithOverrides(parameter.$.Name, operationName, context.overrides, {
      acronymAware: context.acronymAware
    }),
    odataName: parameter.$.Name,
    odataType: parameter.$.Type,
    edmType,
    typeMapping: typeMappingFor(edmType, context),
    isNullable: parameter.$.Nullable !== "false",
    isCollection
  }
}

const returnTypeOf = (typeString: string, isNullable: boolean, context: DigestContext) => {
  const { edmType, isCollection } = resolveType(typeString, context)
  return { odataType: typeString, edmType, typeMapping: typeMappingFor(edmType, context), isCollection, isNullable }
}

type OperationDraft = Omit<OperationModel, "name" | "paramsTypeName"> & { readonly order: number }

const digestOperations = (
  schemas: ReadonlyArray<EdmxSchema>,
  container: EntityContainer | undefined,
  context: DigestContext,
  api: NameScope
): Map<string, OperationModel> => {
  const drafts: Array<OperationDraft> = []

  if (context.version === "V2") {
    for (const functionImport of container?.FunctionImport ?? []) {
      // V3 bindable function imports need a binding parameter; they are not generated.
      if (functionImport.$.Function || functionImport.$.IsBindable === "true") continue
      const odataName = functionImport.$.Name
      const method = functionImport.$["m:HttpMethod"]?.toUpperCase()
      drafts.push({
        fqName: `${context.mainNamespace}.${odataName}`,
        namespace: context.mainNamespace,
        odataName,
        type: "Function",
        urlName: odataName,
        isBound: false,
        parameters: (functionImport.Parameter ?? []).map((p) => digestParameter(p, odataName, context)),
        ...(method === "GET" || method === "POST" ? { httpMethod: method } : {}),
        ...(functionImport.$.ReturnType
          ? { returnType: returnTypeOf(functionImport.$.ReturnType, false, context) }
          : {}),
        ...(functionImport.$.EntitySet ? { entitySetPath: functionImport.$.EntitySet } : {}),
        order: drafts.length
      })
    }
  } else {
    // Unbound operations are invoked through their import name.
    const importNames = new Map<string, string>()
    for (const functionImport of container?.FunctionImport ?? []) {
      const target = functionImport.$.Function ? qualify(functionImport.$.Function, context) : undefined
      if (target && !importNames.has(target)) importNames.set(target, functionImport.$.Name)
    }
    for (const actionImport of container?.ActionImport ?? []) {
      const target = qualify(actionImport.$.Action, context)
      if (!importNames.has(target)) importNames.set(target, actionImport.$.Name)
    }
    for (const schema of schemas) {
      const ns = schema.$.Namespace
      const declared: Array<[Operation, "Function" | "Action"]> = [
        ...(schema.Function ?? []).map((op) => [op, "Function"] as [Operation, "Function"]),
        ...(schema.Action ?? []).map((op) => [op, "Action"] as [Operation, "Action"])
      ]
      for (const [operation, type] of declared) {
        const odataName = operation.$.Name
        const fqName = `${ns}.${odataName}`
        const isBound = operation.$.IsBound === "true"
        const allParams = (operation.Parameter ?? []).map((p) => digestParameter(p, odataName, context))
        const returnType = operation.ReturnType?.[0]
        const returnTypeName = returnType?.$?.Type ?? returnType?.Type
        drafts.push({
          fqName,
          namespace: ns,
          odataName,
          type,
          urlName: importNames.get(fqName) ?? odataName,
          isBound,
          parameters: isBound ? allParams.slice(1) : allParams,
          ...(isBound && allParams.length > 0 ? { bindingParameter: allParams[0] } : {}),
          ...(returnTypeName
            ? { returnType: returnTypeOf(returnTypeName, returnType?.$?.Nullable !== "false", context) }
            : {}),
          ...(operation.$.EntitySetPath ? { entitySetPath: operation.$.EntitySetPath } : {}),
          order: drafts.length
        })
      }
    }
  }

  // Unbound operations claim names before bound ones, in declaration order.
  const ordered = [...drafts].sort((a, b) => Number(a.isBound) - Number(b.isBound) || a.order - b.order)
  const operations = new Map<string, OperationModel>()
  for (const { order: _, ...draft } of ordered) {
    const preferred = getOperationNameWithOverrides(draft.odataName, context.overrides, {
      acronymAware: context.acronymAware
    })
    const bindingType = draft.bindingParameter
      ? context.typeNames.get(draft.bindingParameter.edmType)?.name ?? ""
      : ""
    const withParams = `${preferred}With${draft.parameters.map((p) => toPascalCase(p.name)).join("And")}`
    const candidates = [
      preferred,
      ...(bindingType ? [`${toCamelCase(bindingType)}${toPascalCase(preferred)}`] : []),
      ...(draft.parameters.length > 0 ? [withParams] : [])
    ]
    const names = api.claim(candidates, (base) => ({
      name: base,
      ...(draft.parameters.length > 0
        ? { "T:params": base === preferred ? `${toPascalCase(draft.odataName)}Params` : `${toPascalCase(base)}Params` }
        : {})
    }))
    let id = draft.bindingParameter ? `${draft.fqName}(${draft.bindingParameter.odataType})` : draft.fqName
    for (let n = 2; operations.has(id); n++) id = `${draft.fqName}~${n}`
    operations.set(id, {
      ...draft,
      name: names.name,
      ...(names["T:params"] ? { paramsTypeName: names["T:params"] } : {})
    })
  }
  return operations
}
