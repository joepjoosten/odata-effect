/**
 * Generator for Models.ts - Effect Schema definitions.
 *
 * @since 1.0.0
 */
import type {
  ComplexTypeModel,
  DataModel,
  EntityTypeModel,
  EnumTypeModel,
  NavigationPropertyModel,
  PropertyModel
} from "../model/DataModel.js"
import { findType, header, ModelImports, type ModuleOptions, namespaceImports } from "./ModuleWriter.js"
import { formatObjectKey, isIdentifierName } from "./NamingHelper.js"

/**
 * Options for models generation.
 *
 * @since 1.4.0
 * @category types
 */
export interface ModelsGeneratorOptions extends Partial<ModuleOptions> {
  /**
   * Generate only these types (fully qualified names); referenced types are
   * imported from `modelModule`. Defaults to all types.
   */
  readonly types?: ReadonlyArray<string> | undefined
}

/**
 * Generate the Models.ts file content.
 *
 * @since 1.0.0
 * @category generation
 */
export const generateModels = (dataModel: DataModel, options?: ModelsGeneratorOptions): string => {
  const included = options?.types ? new Set(options.types) : undefined
  const select = <T extends { readonly fqName: string }>(types: Map<string, T>): Array<T> =>
    [...types.values()].filter((type) => !included || included.has(type.fqName))
  const enumTypes = select(dataModel.enumTypes)
  const complexTypes = select(dataModel.complexTypes)
  const entityTypes = select(dataModel.entityTypes)
  const structured = [...complexTypes, ...entityTypes]

  // Schemas of types outside this module are imported from their own modules.
  const imports = new ModelImports({ esmExtensions: options?.esmExtensions ?? true, modelModule: options?.modelModule })
  const local = new Set([...enumTypes, ...structured].map((type) => type.fqName))
  for (const type of structured) {
    for (const property of type.properties) {
      const target = findType(dataModel, property.edmType)
      if (target && !local.has(target.fqName)) imports.add(target.name, target.fqName)
    }
    for (const navigation of type.navigationProperties) {
      if (!local.has(navigation.targetFqName)) imports.add(navigation.targetType, navigation.targetFqName)
    }
  }

  const body: Array<string> = []
  if (dataModel.version === "V2" && structured.some((type) => type.navigationProperties.some((n) => n.isCollection))) {
    body.push(...v2NavigationCollectionHelper, ``)
  }
  // Interfaces come first so that recursive schemas can be typed with Schema.suspend.
  for (const type of structured) body.push(...generateModelInterface(type, dataModel), ``)
  for (const enumType of enumTypes) body.push(...generateEnumType(enumType), ``)
  for (const complexType of complexTypes) body.push(...generateComplexType(complexType, dataModel), ``)
  for (const entityType of entityTypes) body.push(...generateEntityType(entityType, dataModel), ``)
  const code = body.join("\n")

  return [
    ...header(`Effect Schema models for ${dataModel.serviceName} OData service.`),
    ...namespaceImports(code, [
      { name: "Schema", from: "effect/Schema" },
      { name: "SchemaGetter", from: "effect/SchemaGetter" },
      { name: "BigDecimal", from: "effect/BigDecimal", typeOnly: true },
      { name: "DateTime", from: "effect/DateTime", typeOnly: true },
      { name: "Duration", from: "effect/Duration", typeOnly: true },
      { name: "OData", from: "@odata-effect/odata-effect", named: true },
      { name: "ODataSchema", from: "@odata-effect/odata-effect", named: true }
    ]),
    ...imports.render(),
    ``,
    code
  ].join("\n")
}

const v2NavigationCollectionHelper = [
  `const v2NavigationCollection = <A>(`,
  `  schema: Schema.Codec<A, unknown, never, never>`,
  `) => {`,
  `  const collection = Schema.Array(schema)`,
  `  return Schema.Union([`,
  `    collection,`,
  `    Schema.Struct({`,
  `      results: collection`,
  `    }).pipe(`,
  // The source struct has already decoded element schemas (including encodeKeys).
  // Validate decoded values here rather than decoding the wire representation twice.
  `      Schema.decodeTo(Schema.toType(collection), {`,
  `        decode: SchemaGetter.transform((wrapped) => wrapped.results),`,
  `        encode: SchemaGetter.transform((items) => ({ results: items as ReadonlyArray<A> }))`,
  `      })`,
  `    )`,
  `  ])`,
  `}`
]

const doc = (...text: Array<string>): Array<string> => [`/**`, ...text.map((t) => t ? ` * ${t}` : ` *`), ` */`]

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")

const generateEnumType = (enumType: EnumTypeModel): Array<string> => {
  const lines = doc(`${enumType.odataName} enum type.`, ``, `@since 1.0.0`, `@category enums`)
  if (enumType.isFlags) {
    // Flags enums hold one member or several comma-separated members ("Red,Blue").
    const member = `(?:${enumType.members.map((m) => escapeRegExp(m.name)).join("|")})`
    lines.push(
      `export const ${enumType.name} = /*#__PURE__*/ (() => Schema.String.check(Schema.isPattern(/^${member}(?:\\s*,\\s*${member})*$/)))()`
    )
  } else {
    const members = enumType.members.map((m) => JSON.stringify(m.name)).join(", ")
    lines.push(`export const ${enumType.name} = /*#__PURE__*/ (() => Schema.Literals([${members}]))()`)
  }
  lines.push(`export type ${enumType.name} = typeof ${enumType.name}.Type`)
  return lines
}

/**
 * Generate a TypeScript interface for a model.
 */
const generateModelInterface = (type: ComplexTypeModel | EntityTypeModel, dataModel: DataModel): Array<string> => [
  ...doc(
    `${type.odataName} decoded model.`,
    ``,
    `Navigation properties are optional because OData only includes them`,
    `when requested with $expand or returned as deferred V2 links.`,
    ``,
    `@since 1.0.0`,
    `@category models`
  ),
  `export interface ${type.name} {`,
  ...type.properties.map((prop) => `  ${generatePropertyTypeField(prop)}`),
  ...type.navigationProperties.map((navProp) => `  ${generateNavigationTypeField(navProp, dataModel)}`),
  `}`
]

const elementTsType = (prop: PropertyModel): string =>
  prop.isCollection
    ? `ReadonlyArray<${prop.typeMapping.tsType}${prop.isNullable ? " | null" : ""}>`
    : prop.typeMapping.tsType

const generatePropertyTypeField = (prop: PropertyModel): string => {
  const optional = prop.isNullable && !prop.isCollection
  const tsType = elementTsType(prop)
  return `readonly ${formatObjectKey(prop.name)}${optional ? "?" : ""}: ${
    optional ? `${tsType} | null | undefined` : tsType
  }`
}

const generateNavigationTypeField = (navProp: NavigationPropertyModel, dataModel: DataModel): string => {
  const expandedType = navProp.isCollection ? `ReadonlyArray<${navProp.targetType}>` : navProp.targetType
  const deferredType = dataModel.version === "V2" ? " | OData.DeferredContent" : ""
  const nullableType = navProp.isNullable ? " | null" : ""
  return `readonly ${formatObjectKey(navProp.name)}?: ${expandedType}${deferredType}${nullableType} | undefined`
}

const struct = (name: string, fields: Array<string>, encodeKeys: string): Array<string> => [
  `export const ${name} = /*#__PURE__*/ (() => Schema.Struct({`,
  ...fields.map((field, i) => `  ${field}${i === fields.length - 1 ? "" : ","}`),
  `})${encodeKeys})()`
]

const generateComplexType = (complexType: ComplexTypeModel, dataModel: DataModel): Array<string> => {
  const lines = doc(`${complexType.odataName} complex type.`, ``, `@since 1.0.0`, `@category models`)
  const schema = struct(
    complexType.name,
    generateSchemaFields(complexType.properties, complexType.navigationProperties, dataModel),
    generateEncodeKeysPipe([...complexType.properties, ...complexType.navigationProperties])
  )
  schema[schema.length - 1] += ` satisfies Schema.Codec<${complexType.name}, unknown, never, never>`
  lines.push(...schema)
  lines.push(
    ``,
    ...doc(
      `Editable ${complexType.odataName} for creating/updating operations.`,
      ``,
      `@since 1.0.0`,
      `@category models`
    )
  )
  lines.push(...editableStruct(complexType.names.editable, complexType.properties, "input"))
  return lines
}

const editableStruct = (
  name: string,
  properties: ReadonlyArray<PropertyModel>,
  mode: "input" | "partial"
): Array<string> => [
  ...struct(
    name,
    properties.map((prop) =>
      `${formatObjectKey(prop.name)}: ${
        mode === "partial" ? getPartialPropertySchemaType(prop) : getInputPropertySchemaType(prop)
      }`
    ),
    generateEncodeKeysPipe(properties)
  ),
  `export type ${name} = typeof ${name}.Type`
]

const generateEntityType = (entityType: EntityTypeModel, dataModel: DataModel): Array<string> => {
  const { names } = entityType
  const lines = doc(`${entityType.odataName} entity type.`, ``, `@since 1.0.0`, `@category models`)
  const schema = struct(
    entityType.name,
    generateSchemaFields(entityType.properties, entityType.navigationProperties, dataModel),
    generateEncodeKeysPipe([...entityType.properties, ...entityType.navigationProperties])
  )
  schema[schema.length - 1] += ` satisfies Schema.Codec<${entityType.name}, unknown, never, never>`
  lines.push(...schema)

  if (names.id) {
    lines.push(``, ...doc(`${entityType.odataName} ID type.`, ``, `@since 1.0.0`, `@category models`))
    if (entityType.keys.length === 1) {
      // A single key is given as its value or as `{ key: value }`.
      const key = entityType.keys[0]
      const keySchema = getPropertyBaseSchemaType(key)
      lines.push(
        `export const ${names.id} = /*#__PURE__*/ (() => Schema.Union([`,
        `  ${keySchema},`,
        `  Schema.Struct({ ${formatObjectKey(key.name)}: ${keySchema} })`,
        `]))()`
      )
    } else {
      const keyFields = entityType.keys.map((k) => `${formatObjectKey(k.name)}: ${getPropertyBaseSchemaType(k)}`)
      lines.push(`export const ${names.id} = /*#__PURE__*/ (() => Schema.Struct({ ${keyFields.join(", ")} }))()`)
    }
    lines.push(`export type ${names.id} = typeof ${names.id}.Type`)
  }

  // Creating may require writable keys even though updates must never change keys.
  const createName = names.create!
  lines.push(``, `/** Create input for ${entityType.odataName}. @since 1.3.0 @category models */`)
  lines.push(...editableStruct(createName, entityType.properties.filter((p) => p.isCreatable !== false), "input"))

  const updatable = entityType.properties.filter((p) => !p.isKey && p.isUpdatable !== false)
  lines.push(
    ``,
    ...doc(`Editable ${entityType.odataName} for creating/updating operations.`, ``, `@since 1.0.0`, `@category models`)
  )
  lines.push(...editableStruct(names.editable, updatable, "input"))
  lines.push(
    ``,
    ...doc(`Partial editable ${entityType.odataName} for update operations.`, ``, `@since 1.0.0`, `@category models`)
  )
  lines.push(...editableStruct(names.partialEditable!, updatable, "partial"))
  return lines
}

/**
 * Schema fields of a decoded model. Navigation properties are optional and lazy
 * to support expanded payloads without forcing callers to expand them.
 */
const generateSchemaFields = (
  properties: ReadonlyArray<PropertyModel>,
  navigationProperties: ReadonlyArray<NavigationPropertyModel>,
  dataModel: DataModel
): Array<string> => [
  ...properties.map((prop) => {
    const base = getPropertyBaseSchemaType(prop)
    // Collections are never null themselves; nullability applies to their elements.
    const schema = prop.isNullable && !prop.isCollection ? `Schema.optional(Schema.NullOr(${base}))` : base
    return `${formatObjectKey(prop.name)}: ${schema}`
  }),
  ...navigationProperties.map((navProp) =>
    `${formatObjectKey(navProp.name)}: ${getNavigationSchemaType(navProp, dataModel)}`
  )
]

/** Create and editable inputs: nullable values and collections may be omitted. */
const getInputPropertySchemaType = (prop: PropertyModel): string => {
  const base = getPropertyBaseSchemaType(prop)
  if (prop.isCollection) return `Schema.optional(${base})`
  return prop.isNullable ? `Schema.optional(Schema.NullOr(${base}))` : base
}

const getPartialPropertySchemaType = (prop: PropertyModel): string => {
  const base = getPropertyBaseSchemaType(prop)
  return prop.isNullable && !prop.isCollection ? `Schema.optional(Schema.NullOr(${base}))` : `Schema.optional(${base})`
}

const getPropertyBaseSchemaType = (prop: PropertyModel): string => {
  const schema = prop.typeMapping.effectSchema
  // Named metadata schemas may refer back to this model, including through
  // structural properties and editable inputs. Keep the typed lazy boundary
  // inside collection/nullable wrappers, just like navigation schemas.
  const element = isIdentifierName(schema)
    ? `Schema.suspend((): Schema.Codec<${prop.typeMapping.tsType}, unknown, never, never> => ${schema})`
    : schema
  if (!prop.isCollection) return element
  return `Schema.Array(${prop.isNullable ? `Schema.NullOr(${element})` : element})`
}

const getNavigationSchemaType = (navProp: NavigationPropertyModel, dataModel: DataModel): string => {
  const targetType = navProp.targetType
  const targetSchema = `Schema.suspend((): Schema.Codec<${targetType}, unknown, never, never> => ${targetType})`
  const expandedSchema = dataModel.version === "V2" && navProp.isCollection
    ? `v2NavigationCollection(${targetSchema})`
    : navProp.isCollection
    ? `Schema.Array(${targetSchema})`
    : targetSchema
  const baseSchema = dataModel.version === "V2"
    ? `Schema.Union([${expandedSchema}, OData.DeferredContent])`
    : expandedSchema
  const nullableSchema = navProp.isNullable ? `Schema.NullOr(${baseSchema})` : baseSchema
  return `Schema.optional(${nullableSchema})`
}

const generateEncodeKeysPipe = (
  members: ReadonlyArray<{ readonly odataName: string; readonly name: string }>
): string => {
  const mappings = members.filter((member) => member.odataName !== member.name)
  if (mappings.length === 0) return ""
  const entries = mappings.map((member) => `${formatObjectKey(member.name)}: ${JSON.stringify(member.odataName)}`)
  return `.pipe(Schema.encodeKeys({ ${entries.join(", ")} }))`
}
