/**
 * Assemble granular runtime modules and backwards-compatible ESM facades.
 * @since 1.3.0
 */
import type { DataModel } from "../model/DataModel.js"
import { generateIndex } from "./IndexGenerator.js"
import { generateModels } from "./ModelsGenerator.js"
import type { ModuleOptions } from "./ModuleWriter.js"
import { formatRelativeImport } from "./NamingHelper.js"
import { generateNavigations } from "./NavigationGenerator.js"
import { generatedOperations, generateOperations } from "./OperationsGenerator.js"
import { generateQueryModels } from "./QueryModelsGenerator.js"
import { generateServiceFns } from "./ServiceFnGenerator.js"

/** A generated source module, relative to the source directory. @since 1.3.0 */
export interface SourceFile {
  readonly fileName: string
  readonly content: string
}

/**
 * Allocate portable filenames, including on case-insensitive filesystems.
 * Input is sorted by metadata identity before allocation; suffixes resolve both
 * sanitized-name and case collisions without changing public identifiers.
 */
const moduleNames = (entries: ReadonlyArray<readonly [string, string]>, prefix: string): Map<string, string> => {
  const used = new Set<string>()
  return new Map(
    [...entries].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([id, name]) => {
      const base = `${prefix}.${name.replace(/[^A-Za-z0-9_$]/g, "_")}`
      let candidate = base
      let suffix = 2
      while (used.has(candidate.toLowerCase())) candidate = `${base}_${suffix++}`
      used.add(candidate.toLowerCase())
      return [id, candidate]
    })
  )
}

/**
 * Generate source files: one module per model type, operation and entity set
 * or singleton, plus facades (`Models`, `Operations`, `Services`) that
 * re-export them, query models, path builders and the index.
 *
 * Every module imports model schemas directly from the module that declares
 * them, so importing one service or operation only loads the schemas it uses.
 *
 * @since 1.3.0
 * @category generation
 */
export const generateSourceFiles = (
  model: DataModel,
  options: { readonly esmExtensions: boolean }
): Array<SourceFile> => {
  const files: Array<SourceFile> = []
  const specifier = (name: string) => formatRelativeImport(name, options.esmExtensions)
  const types = [...model.enumTypes.values(), ...model.complexTypes.values(), ...model.entityTypes.values()]
  const modelModules = moduleNames(types.map((type) => [type.fqName, type.name]), "Models")
  const moduleOptions: ModuleOptions = {
    esmExtensions: options.esmExtensions,
    modelModule: (fqName) => modelModules.get(fqName) ?? "Models"
  }

  for (const [fqName, module] of modelModules) {
    files.push({ fileName: `${module}.ts`, content: generateModels(model, { ...moduleOptions, types: [fqName] }) })
  }
  files.push({
    fileName: "Models.ts",
    content: [...modelModules.values()].map((module) => `export * from "${specifier(module)}"\n`).join("")
  })

  const operations = generatedOperations(model)
  const operationModules = moduleNames(operations.map(([id, operation]) => [id, operation.name]), "Operations")
  const operationExports: Array<string> = []
  for (const [id, module] of operationModules) {
    const result = generateOperations(model, { ...moduleOptions, operations: [id] })
    files.push({ fileName: `${module}.ts`, content: result.operationsFile!.content })
    // Every operation module declares the shared error and context types; export them once.
    if (operationExports.length === 0) {
      operationExports.push(`export type { OperationsError, OperationsContext } from "${specifier(module)}"`)
    }
    operationExports.push(`export * from "${specifier(module)}"`)
  }
  if (operations.length) files.push({ fileName: "Operations.ts", content: operationExports.join("\n") + "\n" })

  const serviceModules = moduleNames(
    [...model.entitySets.keys(), ...model.singletons.keys()].map((name) => [name, name]),
    "Services"
  )
  const crudModule = model.version === "V4" ? "CrudV4" : "Crud"
  const serviceExports = [
    `export type { CrudError, CrudContext, CrudService } from "@odata-effect/odata-effect/${crudModule}"`
  ]
  for (const [name, module] of serviceModules) {
    const entitySet = model.entitySets.get(name)
    const singleton = model.singletons.get(name)
    const subset: DataModel = {
      ...model,
      entitySets: new Map(entitySet ? [[name, entitySet]] : []),
      singletons: new Map(singleton ? [[name, singleton]] : [])
    }
    files.push({ fileName: `${module}.ts`, content: generateServiceFns(subset, moduleOptions).servicesFile.content })
    serviceExports.push(`export * from "${specifier(module)}"`)
  }
  files.push({ fileName: "Services.ts", content: serviceExports.join("\n") + "\n" })
  // Both of these templates import model types only: no runtime schema edges.
  files.push({ fileName: "QueryModels.ts", content: generateQueryModels(model, moduleOptions) })
  for (const file of generateNavigations(model, moduleOptions).navigationFiles) files.push(file)
  files.push({ fileName: "index.ts", content: generateIndex(model, options) })
  return files
}
