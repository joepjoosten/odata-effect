/**
 * Generator for entity services using the crud factory.
 *
 * This module generates a single Services.ts file that creates CRUD services
 * for all entity sets using the crud factory from @odata-effect/odata-effect.
 *
 * @since 1.0.0
 */
import type { DataModel, EntitySetModel, EntityTypeModel, SingletonModel } from "../model/DataModel.js"
import {
  header,
  ModelImports,
  type ModuleOptions,
  namespaceImports,
  str,
  usesName,
  versionConfig
} from "./ModuleWriter.js"
import { formatObjectKey } from "./NamingHelper.js"

/**
 * Generated service file.
 *
 * @since 1.0.0
 * @category types
 */
export interface GeneratedServiceFile {
  readonly fileName: string
  readonly content: string
}

/**
 * Result of service generation.
 *
 * @since 1.0.0
 * @category types
 */
export interface ServiceGenerationResult {
  readonly servicesFile: GeneratedServiceFile
}

/**
 * Options for service generation.
 *
 * @since 1.0.0
 * @category types
 */
export type ServiceGeneratorOptions = ModuleOptions

/**
 * Generate the Services.ts file using the crud factory, for all entity sets and
 * singletons of the model.
 *
 * @since 1.0.0
 * @category generation
 */
export const generateServiceFns = (
  dataModel: DataModel,
  options: ServiceGeneratorOptions
): ServiceGenerationResult => ({
  servicesFile: { fileName: "Services.ts", content: generateServicesFile(dataModel, options) }
})

/**
 * Edm types of the key properties, by OData property name.
 *
 * @since 1.4.0
 * @category generation
 */
export const keyTypesLiteral = (entityType: EntityTypeModel): string =>
  `{ ${entityType.keys.map((key) => `${formatObjectKey(key.odataName)}: ${str(key.edmType)}`).join(", ")} }`

/**
 * An arrow function converting a generated ID value into an entity key record
 * keyed by OData property names. Values are passed through unformatted; the
 * runtime formats them using the key types.
 *
 * @since 1.4.0
 * @category generation
 */
export const idToKeyFunction = (entityType: EntityTypeModel): string => {
  const idType = entityType.names.id!
  if (entityType.keys.length === 1) {
    const key = entityType.keys[0]
    // Key values may themselves be objects (DateTime, Duration, Int64, BigDecimal),
    // so the record form is recognised with the runtime's key-record guard.
    return `(id: ${idType}): EntityKey => ({ ${
      formatObjectKey(key.odataName)
    }: ODataUrlFormat.isEntityKeyRecord(id) ? id.${formatMember(key.name)} : id })`
  }
  const entries = entityType.keys.map((key) => `${formatObjectKey(key.odataName)}: id.${formatMember(key.name)}`)
  return `(id: ${idType}): EntityKey => ({ ${entries.join(", ")} })`
}

const formatMember = (name: string): string => formatObjectKey(name) === name ? name : `[${JSON.stringify(name)}]`

const generateServicesFile = (dataModel: DataModel, options: ModuleOptions): string => {
  const config = versionConfig(dataModel.version)
  const imports = new ModelImports(options)
  const body: Array<string> = []
  for (const entitySet of dataModel.entitySets.values()) {
    const entityType = dataModel.entityTypes.get(entitySet.entityTypeFqName)
    if (entityType) body.push(...generateEntitySet(entitySet, entityType, dataModel, imports), ``)
  }
  for (const singleton of dataModel.singletons.values()) {
    const entityType = dataModel.entityTypes.get(singleton.typeFqName)
    if (entityType) body.push(...generateSingleton(singleton, entityType, dataModel, imports), ``)
  }
  const code = body.join("\n")
  const crudImports = ["crud", "EntityKey", "readCollection", "readOne"]
    .filter((name) => usesName(code, name))
    .map((name) => name === "EntityKey" ? "type EntityKey" : name)
  const crudPath = `@odata-effect/odata-effect/${config.crudModule}`
  return [
    ...header(`Entity services for ${dataModel.serviceName} OData ${dataModel.version}.`),
    ...(crudImports.length ? [`import { ${crudImports.join(", ")} } from "${crudPath}"`] : []),
    ...namespaceImports(code, [
      { name: "Client", from: `@odata-effect/odata-effect/${config.clientModule}` },
      { name: "ODataUrlFormat", from: "@odata-effect/odata-effect/ODataUrlFormat" },
      { name: "Schema", from: "effect/Schema", typeOnly: true }
    ]),
    ...imports.render(),
    ``,
    `// Re-export types for convenience`,
    `export type { CrudError, CrudContext, CrudService } from "${crudPath}"`,
    ``,
    code
  ].join("\n")
}

const generateEntitySet = (
  entitySet: EntitySetModel,
  entityType: EntityTypeModel,
  dataModel: DataModel,
  imports: ModelImports
): Array<string> => {
  const config = versionConfig(dataModel.version)
  const queryOptions = `Client.${config.queryOptionsType}`
  const { names } = entitySet
  const fq = entityType.fqName
  const entity = imports.add(entityType.name, fq)
  const create = imports.add(entityType.names.create!, fq)
  const editable = imports.add(entityType.names.editable, fq)
  const partial = imports.add(entityType.names.partialEditable!, fq)
  const path = str(entitySet.name)
  const hasKeys = entityType.names.id !== undefined && names.getById !== undefined
  const idType = hasKeys ? imports.add(entityType.names.id!, fq, true) : "never"

  const lines = [
    `/**`,
    ` * CRUD service for the ${entitySet.name} entity set.`,
    ` *`,
    ` * @since 1.0.0`,
    ` * @category services`,
    ` */`,
    `export const ${names.service} = /*#__PURE__*/ crud({`,
    `  path: ${path},`,
    `  entityType: ${str(entityType.fqName)},`,
    `  schema: ${entity},`,
    `  editableSchema: ${editable},`,
    `  createSchema: ${create},`,
    `  partialEditableSchema: ${partial},`,
    ...(hasKeys
      ? [`  keyTypes: ${keyTypesLiteral(entityType)},`, `  idToKey: ${idToKeyFunction(entityType)}`]
      : [`  idToKey: (id: never): EntityKey => id`]),
    `})`,
    `export const ${names.getAll} = (options?: ${queryOptions}) => readCollection(${path}, ${entity}, options)`,
    `export const ${names.create} = (entity: ${create}) => Client.post(${path}, entity, ${create}, ${entity})`,
    `export const ${names.getAllWithSchema} = <A, I, R>(schema: Schema.Codec<A, I, R>, options?: ${queryOptions}) =>`,
    `  Client.getCollection(${path}, schema, options)`
  ]
  if (hasKeys) {
    // Key-based functions share the service implementation, so that key
    // formatting errors and 404 responses fail with the same typed errors.
    const requestOptions = `Client.${config.requestOptionsType}`
    lines.push(
      `export const ${names.getById} = (id: ${idType}, options?: ${queryOptions}) =>`,
      `  ${names.service}.getById(id, options)`,
      `export const ${names.getByIdWithSchema} = <A, I, R>(id: ${idType}, schema: Schema.Codec<A, I, R>, options?: ${queryOptions}) =>`,
      `  ${names.service}.getByIdWithSchema(id, schema, options)`,
      `export const ${names.update} = (id: ${idType}, entity: Partial<${editable}>, requestOptions?: ${requestOptions}) =>`,
      `  ${names.service}.update(id, entity, requestOptions)`,
      `export const ${names.delete} = (id: ${idType}, requestOptions?: ${requestOptions}) =>`,
      `  ${names.service}.delete(id, requestOptions)`
    )
  }
  return lines
}

const generateSingleton = (
  singleton: SingletonModel,
  entityType: EntityTypeModel,
  dataModel: DataModel,
  imports: ModelImports
): Array<string> => {
  const config = versionConfig(dataModel.version)
  const queryOptions = `Client.${config.queryOptionsType}`
  const fq = entityType.fqName
  const entity = imports.add(entityType.name, fq)
  const partial = imports.add(entityType.names.partialEditable!, fq)
  const path = str(singleton.name)
  return [
    `/**`,
    ` * Read the ${singleton.name} singleton.`,
    ` *`,
    ` * @since 1.4.0`,
    ` * @category singletons`,
    ` */`,
    `export const ${singleton.names.get} = (options?: ${queryOptions}) => readOne(${path}, ${entity}, options)`,
    `export const ${singleton.names.getWithSchema} = <A, I, R>(schema: Schema.Codec<A, I, R>, options?: ${queryOptions}) =>`,
    `  Client.get(${path}, schema, options)`,
    `/** Update the ${singleton.name} singleton (PATCH). @since 1.4.0 @category singletons */`,
    `export const ${singleton.names.update} = (entity: ${partial}, requestOptions?: Client.${config.requestOptionsType}) =>`,
    `  Client.patch(${path}, entity, ${partial}, requestOptions)`
  ]
}
