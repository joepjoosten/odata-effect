/**
 * Generator for index.ts - Public API exports.
 *
 * @since 1.0.0
 */
import type { DataModel } from "../model/DataModel.js"
import { header } from "./ModuleWriter.js"
import { formatRelativeImport } from "./NamingHelper.js"
import { getPathBuildersModuleName } from "./NavigationGenerator.js"
import { generatedOperations, getOperationsModuleName } from "./OperationsGenerator.js"

/**
 * Options for index generation.
 *
 * @since 1.0.0
 * @category types
 */
export interface IndexGeneratorOptions {
  /**
   * Add .js extensions to relative imports for ESM compatibility.
   */
  readonly esmExtensions: boolean
}

const exportList = (names: ReadonlyArray<string>, module: string, esmExtensions: boolean): Array<string> =>
  names.length === 0 ? [] : [
    `export {`,
    ...names.map((name, i) => `  ${name}${i === names.length - 1 ? "" : ","}`),
    `} from "${formatRelativeImport(module, esmExtensions)}"`,
    ``
  ]

/**
 * Generate the index.ts file content.
 *
 * @since 1.0.0
 * @category generation
 */
export const generateIndex = (dataModel: DataModel, options: IndexGeneratorOptions): string => {
  const { esmExtensions } = options

  const modelExports: Array<string> = [...dataModel.enumTypes.values()].map((enumType) => enumType.name)
  for (const complexType of dataModel.complexTypes.values()) {
    modelExports.push(complexType.name, complexType.names.editable)
  }
  for (const entityType of dataModel.entityTypes.values()) {
    const { create, editable, id, partialEditable } = entityType.names
    modelExports.push(entityType.name, create!, ...(id ? [id] : []), editable, partialEditable!)
  }

  const serviceExports: Array<string> = []
  for (const { names } of dataModel.entitySets.values()) {
    serviceExports.push(names.service, names.getAll, names.getAllWithSchema, names.create)
    for (const name of [names.getById, names.getByIdWithSchema, names.update, names.delete]) {
      if (name) serviceExports.push(name)
    }
  }
  for (const { names } of dataModel.singletons.values()) {
    serviceExports.push(names.get, names.getWithSchema, names.update)
  }
  serviceExports.push(`type CrudError`, `type CrudContext`, `type CrudService`)

  const queryExports: Array<string> = []
  for (const type of [...dataModel.complexTypes.values(), ...dataModel.entityTypes.values()]) {
    queryExports.push(type.names.queryInstance, `type ${type.names.queryInterface}`)
  }
  for (const entityType of dataModel.entityTypes.values()) {
    if (entityType.names.queryFactory) queryExports.push(entityType.names.queryFactory)
  }

  const operationsModule = getOperationsModuleName()
  return [
    ...header(`Effect-based OData client for ${dataModel.serviceName} service.`),
    ``,
    `// Models`,
    ...exportList(modelExports, "Models", esmExtensions),
    `// Entity Services`,
    `// Use toPromise(runtime) from PathBuilders to convert Effect to Promise`,
    ...exportList(serviceExports, "Services", esmExtensions),
    ...(generatedOperations(dataModel).length > 0
      ? [
        `// Operations (FunctionImports, Functions, Actions)`,
        `export * as ${operationsModule} from "${formatRelativeImport(operationsModule, esmExtensions)}"`,
        ``
      ]
      : []),
    `// Path Builders (tree-shakable navigation)`,
    `export * from "${formatRelativeImport(getPathBuildersModuleName(), esmExtensions)}"`,
    ``,
    `// Query Models`,
    ...exportList(queryExports, "QueryModels", esmExtensions)
  ].join("\n")
}
