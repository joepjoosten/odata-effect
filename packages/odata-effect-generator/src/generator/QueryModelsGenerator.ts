/**
 * Generator for QueryModels.ts - Type-safe query paths.
 *
 * @since 1.0.0
 */
import type { ComplexTypeModel, DataModel, EntityTypeModel, PropertyModel } from "../model/DataModel.js"
import { findType, header, ModelImports, type ModuleOptions, str, usesName } from "./ModuleWriter.js"
import { formatObjectKey } from "./NamingHelper.js"

/**
 * Options for query models generation.
 *
 * @since 1.0.0
 * @category types
 */
export type QueryModelsGeneratorOptions = ModuleOptions

const QUERY_BUILDER_EXPORTS = [
  "StringPath",
  "NumberPath",
  "BooleanPath",
  "DateTimePath",
  "DurationPath",
  "Int64Path",
  "BigDecimalPath",
  "EntityPath",
  "CollectionPath",
  "createQueryBuilder",
  "QueryBuilder"
]

/**
 * Generate the QueryModels.ts file content.
 *
 * @since 1.0.0
 * @category generation
 */
export const generateQueryModels = (dataModel: DataModel, options: QueryModelsGeneratorOptions): string => {
  const imports = new ModelImports(options)
  const body: Array<string> = []
  const types: Array<ComplexTypeModel | EntityTypeModel> = [
    ...dataModel.complexTypes.values(),
    ...dataModel.entityTypes.values()
  ]
  for (const type of types) {
    body.push(...generateQueryInterface(type, dataModel), ``)
    body.push(...generateQueryInstance(type, dataModel), ``)
  }
  // Query builder factories for entity types exposed by an entity set.
  for (const entityType of dataModel.entityTypes.values()) {
    if (!entityType.names.queryFactory) continue
    imports.add(entityType.name, entityType.fqName, true)
    body.push(...generateQueryFactory(entityType), ``)
  }
  const code = body.join("\n")
  const runtime = QUERY_BUILDER_EXPORTS.filter((name) => usesName(code, name))
    .map((name) => name === "QueryBuilder" ? "type QueryBuilder" : name)
  return [
    ...header(`Type-safe query paths for ${dataModel.serviceName} entities.`),
    ...(runtime.length ? [`import { ${runtime.join(", ")} } from "@odata-effect/odata-effect/QueryBuilder"`] : []),
    ...imports.render(),
    ``,
    code
  ].join("\n")
}

/** Query path class of a property; collections of structured types use CollectionPath. */
const pathClass = (prop: PropertyModel): string => {
  const base = prop.typeMapping.queryPath.split("<")[0]
  return prop.isCollection && base === "EntityPath" ? "CollectionPath" : base
}

const generateQueryInterface = (type: EntityTypeModel | ComplexTypeModel, dataModel: DataModel): Array<string> => [
  `/**`,
  ` * Query paths for ${type.odataName}.`,
  ` *`,
  ` * @since 1.0.0`,
  ` * @category query-paths`,
  ` */`,
  `export interface ${type.names.queryInterface} {`,
  ...type.properties.map((prop) => {
    const cls = pathClass(prop)
    const target = findType(dataModel, prop.edmType)
    const pathType = (cls === "EntityPath" || cls === "CollectionPath") && target && "names" in target
      ? `${cls}<${target.names.queryInterface}>`
      : cls
    return `  readonly ${formatObjectKey(prop.name)}: ${pathType}`
  }),
  ...type.navigationProperties.map((navProp) => {
    const target = dataModel.entityTypes.get(navProp.targetFqName)!
    const cls = navProp.isCollection ? "CollectionPath" : "EntityPath"
    return `  readonly ${formatObjectKey(navProp.name)}: ${cls}<${target.names.queryInterface}>`
  }),
  `}`
]

const generateQueryInstance = (type: EntityTypeModel | ComplexTypeModel, dataModel: DataModel): Array<string> => {
  const version = str(dataModel.version)
  const fields = [
    ...type.properties.map((prop) => {
      const cls = pathClass(prop)
      const target = findType(dataModel, prop.edmType)
      if ((cls === "EntityPath" || cls === "CollectionPath") && target && "names" in target) {
        return `${formatObjectKey(prop.name)}: new ${cls}(${
          str(prop.odataName)
        }, () => ${target.names.queryInstance}, { version: ${version} })`
      }
      return `${formatObjectKey(prop.name)}: new ${cls}(${str(prop.odataName)}, { version: ${version}, edmType: ${
        str(prop.edmType)
      } })`
    }),
    ...type.navigationProperties.map((navProp) => {
      const target = dataModel.entityTypes.get(navProp.targetFqName)!
      const cls = navProp.isCollection ? "CollectionPath" : "EntityPath"
      return `${formatObjectKey(navProp.name)}: new ${cls}(${
        str(navProp.odataName)
      }, () => ${target.names.queryInstance}, { version: ${version} })`
    })
  ]
  return [
    `/**`,
    ` * Query paths instance for ${type.odataName}.`,
    ` *`,
    ` * @since 1.0.0`,
    ` * @category query-paths`,
    ` */`,
    `export const ${type.names.queryInstance}: ${type.names.queryInterface} = /*#__PURE__*/ (() => ({`,
    ...fields.map((field, i) => `  ${field}${i === fields.length - 1 ? "" : ","}`),
    `}))()`
  ]
}

const generateQueryFactory = (entityType: EntityTypeModel): Array<string> => {
  const { queryFactory, queryInstance, queryInterface } = entityType.names
  return [
    `/**`,
    ` * Creates a type-safe query builder for ${entityType.odataName} entities.`,
    ` *`,
    ` * @since 1.0.0`,
    ` * @category constructors`,
    ` */`,
    `export const ${queryFactory} = (): QueryBuilder<${entityType.name}, ${queryInterface}> =>`,
    `  createQueryBuilder<${entityType.name}, ${queryInterface}>(${queryInstance})`
  ]
}
