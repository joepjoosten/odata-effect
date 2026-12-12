/**
 * Generator for OData operations (FunctionImports, Functions, Actions).
 *
 * OData V2: FunctionImports (GET or POST as declared by `m:HttpMethod`)
 * OData V4: Functions (GET, parameters in the URL) and Actions (POST, parameters in the body),
 * unbound (invoked through their FunctionImport/ActionImport) or bound to an entity or
 * entity collection (invoked on a path).
 *
 * @since 1.0.0
 */
import type { DataModel, OperationModel, OperationParameterModel } from "../model/DataModel.js"
import {
  findType,
  header,
  ModelImports,
  type ModuleOptions,
  namespaceImports,
  str,
  versionConfig
} from "./ModuleWriter.js"
import { formatObjectKey, formatRelativeImport } from "./NamingHelper.js"
import { getPathBuildersModuleName } from "./NavigationGenerator.js"

/**
 * Get the function name for an operation.
 * Note: operation.name is already the final identifier assigned by the Digester.
 *
 * @since 1.0.0
 * @category naming
 */
export const getOperationFunctionName = (operation: OperationModel): string => operation.name

/**
 * Get the operations module name.
 *
 * @since 1.0.0
 * @category naming
 */
export const getOperationsModuleName = (): string => "Operations"

/**
 * Generated operations file.
 *
 * @since 1.0.0
 * @category types
 */
export interface GeneratedOperationsFile {
  readonly fileName: string
  readonly content: string
}

/**
 * Result of operations generation.
 *
 * @since 1.0.0
 * @category types
 */
export interface OperationsGenerationResult {
  readonly operationsFile: GeneratedOperationsFile | null
}

/**
 * Options for operations generation.
 *
 * @since 1.0.0
 * @category types
 */
export interface OperationsGeneratorOptions extends ModuleOptions {
  /** Generate only these operations (ids of `DataModel.operations`). Defaults to all. */
  readonly operations?: ReadonlyArray<string> | undefined
}

/** Whether a parameter can be written as a URL literal. */
const isUrlParameter = (param: OperationParameterModel, dataModel: DataModel): boolean =>
  !param.isCollection &&
  (param.edmType.startsWith("Edm.") ? param.typeMapping.tsType !== "unknown" : dataModel.enumTypes.has(param.edmType))

/**
 * Why an operation cannot be generated, or `undefined` when it can.
 *
 * - Functions whose parameters cannot be written as URL literals (structured
 *   or collection values) are not generated.
 * - Bound operations are generated for entity and entity collection bindings only.
 *
 * @since 1.4.0
 * @category generation
 */
export const unsupportedReason = (operation: OperationModel, dataModel: DataModel): string | undefined => {
  if (operation.isBound) {
    if (!operation.bindingParameter) return "bound operation without binding parameter"
    if (!dataModel.entityTypes.has(operation.bindingParameter.edmType)) return "binding parameter is not an entity type"
  }
  if (operation.type === "Function" && !operation.parameters.every((p) => isUrlParameter(p, dataModel))) {
    return "function parameters that cannot be written as URL literals"
  }
  return undefined
}

/**
 * The operations that are generated, by id.
 *
 * @since 1.4.0
 * @category generation
 */
export const generatedOperations = (dataModel: DataModel): Array<[string, OperationModel]> =>
  [...dataModel.operations].filter(([, operation]) => unsupportedReason(operation, dataModel) === undefined)

/**
 * Generate the operations file.
 *
 * @since 1.0.0
 * @category generation
 */
export const generateOperations = (
  dataModel: DataModel,
  options: OperationsGeneratorOptions
): OperationsGenerationResult => {
  const only = options.operations ? new Set(options.operations) : undefined
  const operations = generatedOperations(dataModel).filter(([id]) => !only || only.has(id)).map(([, op]) => op)
  if (operations.length === 0) {
    return { operationsFile: null }
  }
  return {
    operationsFile: {
      fileName: `${getOperationsModuleName()}.ts`,
      content: generateOperationsFile(operations, dataModel, options)
    }
  }
}

const generateOperationsFile = (
  operations: ReadonlyArray<OperationModel>,
  dataModel: DataModel,
  options: ModuleOptions
): string => {
  const config = versionConfig(dataModel.version)
  const isV4 = dataModel.version === "V4"
  const imports = new ModelImports(options)
  const body: Array<string> = [
    `/**`,
    ` * Error type for operation calls.`,
    ` *`,
    ` * @since 1.0.0`,
    ` * @category errors`,
    ` */`,
    isV4
      ? `export type OperationsError = ODataOps.V4OperationError | HttpBody.HttpBodyError`
      : `export type OperationsError = ODataOps.FunctionImportError`,
    ``,
    `/**`,
    ` * Dependencies required for operation calls.`,
    ` *`,
    ` * @since 1.0.0`,
    ` * @category context`,
    ` */`,
    `export type OperationsContext = ODataClientConfig | HttpClient.HttpClient`,
    ``
  ]
  for (const operation of operations) {
    body.push(...generateOperation(operation, dataModel, imports), ``)
  }
  const code = body.join("\n")
  const usesBoundPath = operations.some((op) => op.isBound)
  return [
    ...header(`OData operations for ${dataModel.serviceName} OData ${dataModel.version}.`),
    ...namespaceImports(code, [
      { name: "BigDecimal", from: "effect/BigDecimal", typeOnly: true },
      { name: "DateTime", from: "effect/DateTime", typeOnly: true },
      { name: "Duration", from: "effect/Duration", typeOnly: true },
      { name: "Effect", from: "effect/Effect" },
      { name: "Schema", from: "effect/Schema" },
      { name: "HttpClient", from: "effect/http", named: true },
      { name: "HttpBody", from: "effect/http/HttpBody", typeOnly: true },
      { name: "ODataOps", from: "@odata-effect/odata-effect/Operations" },
      { name: "ODataClientConfig", from: `@odata-effect/odata-effect/${config.clientModule}`, named: true },
      { name: "ODataSchema", from: "@odata-effect/odata-effect", named: true }
    ]),
    ...(usesBoundPath
      ? [
        `import type { Path as BoundPath } from "${
          formatRelativeImport(getPathBuildersModuleName(), options.esmExtensions)
        }"`
      ]
      : []),
    ...imports.render(),
    ``,
    code
  ].join("\n")
}

/** The TypeScript type of a value with the given mapping. */
const tsTypeOf = (
  value: {
    readonly typeMapping: { readonly tsType: string }
    readonly edmType: string
    readonly isCollection: boolean
  },
  dataModel: DataModel,
  imports: ModelImports
): string => {
  const model = findType(dataModel, value.edmType)
  const element = model ? imports.add(model.name, model.fqName, true) : value.typeMapping.tsType
  return value.isCollection ? `ReadonlyArray<${element}>` : element
}

/** The schema of a value; model schemas are imported. */
const schemaOf = (
  value: { readonly typeMapping: { readonly effectSchema: string }; readonly edmType: string },
  dataModel: DataModel,
  imports: ModelImports
): string => {
  const model = findType(dataModel, value.edmType)
  return model ? imports.add(model.name, model.fqName) : value.typeMapping.effectSchema
}

const parameterTypesLiteral = (params: ReadonlyArray<OperationParameterModel>): string =>
  `{ ${params.map((p) => `${formatObjectKey(p.odataName)}: ${str(p.edmType)}`).join(", ")} }`

const member = (name: string): string => formatObjectKey(name) === name ? `.${name}` : `[${str(name)}]`

const parametersLiteral = (params: ReadonlyArray<OperationParameterModel>): string =>
  `{ ${params.map((p) => `${formatObjectKey(p.odataName)}: params${member(p.name)}`).join(", ")} }`

const generateOperation = (operation: OperationModel, dataModel: DataModel, imports: ModelImports): Array<string> => {
  const lines: Array<string> = []
  const { parameters, returnType } = operation

  if (operation.paramsTypeName && parameters.length > 0) {
    lines.push(
      `/**`,
      ` * Parameters for ${operation.odataName} operation.`,
      ` *`,
      ` * @since 1.0.0`,
      ` * @category params`,
      ` */`,
      `export interface ${operation.paramsTypeName} {`,
      ...parameters.map((param) =>
        `  readonly ${formatObjectKey(param.name)}${param.isNullable ? "?" : ""}: ${
          tsTypeOf(param, dataModel, imports)
        }`
      ),
      `}`,
      ``
    )
  }

  const binding = operation.bindingParameter
  const bindingType = binding ? dataModel.entityTypes.get(binding.edmType) : undefined
  const signature = [
    ...(binding && bindingType
      ? [`binding: BoundPath<${imports.add(bindingType.name, bindingType.fqName, true)}, ${binding.isCollection}>`]
      : []),
    ...(parameters.length > 0 ? [`params: ${operation.paramsTypeName}`] : [])
  ]
  const result = returnType ? tsTypeOf(returnType, dataModel, imports) : "void"
  const kind = dataModel.version === "V2"
    ? "function import"
    : `${operation.isBound ? "bound " : ""}${operation.type.toLowerCase()}`

  lines.push(
    `/**`,
    ` * Execute the ${operation.odataName} ${kind}.`,
    ` *`,
    ` * @since 1.0.0`,
    ` * @category operations`,
    ` */`,
    `export const ${operation.name} = (${
      signature.join(", ")
    }): Effect.Effect<${result}, OperationsError, OperationsContext> =>`,
    `  Effect.gen(function*() {`,
    `    const config = yield* ODataClientConfig`,
    `    const client = yield* HttpClient.HttpClient`,
    ...(dataModel.version === "V2"
      ? generateV2Call(operation, dataModel, imports)
      : operation.type === "Function"
      ? generateV4FunctionCall(operation, dataModel, imports)
      : generateV4ActionCall(operation, dataModel, imports)),
    `  })`
  )
  return lines
}

const generateV2Call = (operation: OperationModel, dataModel: DataModel, imports: ModelImports): Array<string> => {
  const { parameters, returnType } = operation
  const name = str(operation.urlName)
  const params = parameters.length > 0 ? parametersLiteral(parameters) : "undefined"
  const optionEntries = [
    ...(operation.httpMethod ? [`method: ${str(operation.httpMethod)}`] : []),
    ...(parameters.length > 0 ? [`parameterTypes: ${parameterTypesLiteral(parameters)}`] : [])
  ]
  const options = optionEntries.length > 0 ? `{ ${optionEntries.join(", ")} }` : "undefined"
  if (!returnType) {
    return [`    return yield* ODataOps.executeFunctionImportVoid(client, config, ${name}, ${params}, ${options})`]
  }
  const schema = schemaOf(returnType, dataModel, imports)
  if (returnType.isCollection) {
    return [
      `    return yield* ODataOps.executeFunctionImportCollection(client, config, ${name}, ${schema}, ${params}, ${options})`
    ]
  }
  if (dataModel.entityTypes.has(returnType.edmType) || dataModel.complexTypes.has(returnType.edmType)) {
    return [
      `    return yield* ODataOps.executeFunctionImportEntity(client, config, ${name}, ${schema}, ${params}, ${options})`
    ]
  }
  // Primitive results are wrapped in an object keyed by the function import name.
  return [
    `    return yield* ODataOps.executeFunctionImportPrimitive(client, config, ${name}, ${name}, ${schema}, ${params}, ${options})`
  ]
}

/** URL thunk: URL building errors (invalid literals) become typed failures. */
const v4FunctionUrl = (operation: OperationModel): string => {
  const { parameters } = operation
  const args = parameters.length > 0
    ? `, ${parametersLiteral(parameters)}, { parameterTypes: ${parameterTypesLiteral(parameters)} }`
    : ""
  return operation.isBound
    ? `() => ODataOps.buildV4BoundOperationUrl(binding, ${str(operation.namespace)}, ${
      str(operation.odataName)
    }${args})`
    : `() => ODataOps.buildV4FunctionUrl(${str(operation.urlName)}${args})`
}

const generateV4FunctionCall = (
  operation: OperationModel,
  dataModel: DataModel,
  imports: ModelImports
): Array<string> => {
  const { returnType } = operation
  const url = v4FunctionUrl(operation)
  if (!returnType) return [`    return yield* ODataOps.executeV4FunctionVoid(client, config, ${url})`]
  const schema = schemaOf(returnType, dataModel, imports)
  const executor = returnType.isCollection
    ? "executeV4FunctionCollection"
    : dataModel.entityTypes.has(returnType.edmType) || dataModel.complexTypes.has(returnType.edmType)
    ? "executeV4FunctionEntity"
    : "executeV4FunctionPrimitive"
  return [`    return yield* ODataOps.${executor}(client, config, ${url}, ${schema})`]
}

const generateV4ActionCall = (
  operation: OperationModel,
  dataModel: DataModel,
  imports: ModelImports
): Array<string> => {
  const { parameters, returnType } = operation
  const url = operation.isBound
    ? `\`\${binding}/${operation.namespace}.${operation.odataName}\``
    : str(operation.urlName)
  const lines: Array<string> = []
  let bodyArgs = ""
  if (parameters.length > 0) {
    // Parameters are sent in the body with their OData names, encoded by their schemas.
    lines.push(
      `    const bodySchema = Schema.Struct({`,
      ...parameters.map((param, i) => {
        const element = schemaOf(param, dataModel, imports)
        const schema = param.isCollection ? `Schema.Array(${element})` : element
        return `      ${formatObjectKey(param.odataName)}: ${param.isNullable ? `Schema.optional(${schema})` : schema}${
          i === parameters.length - 1 ? "" : ","
        }`
      }),
      `    })`,
      `    const body: typeof bodySchema.Type = ${parametersLiteral(parameters)}`
    )
    bodyArgs = ", body, bodySchema"
  }
  if (!returnType) {
    lines.push(`    return yield* ODataOps.executeV4ActionVoid(client, config, ${url}${bodyArgs})`)
    return lines
  }
  const schema = schemaOf(returnType, dataModel, imports)
  const executor = returnType.isCollection
    ? "executeV4ActionCollection"
    : dataModel.entityTypes.has(returnType.edmType) || dataModel.complexTypes.has(returnType.edmType)
    ? "executeV4ActionEntity"
    : "executeV4ActionPrimitive"
  lines.push(
    `    return yield* ODataOps.${executor}(client, config, ${url}, ${schema}${bodyArgs})`
  )
  return lines
}
