/**
 * CLI for OData Effect Generator.
 *
 * @since 1.0.0
 */
import { Argument, CliError, Command, Flag } from "effect/cli"
import * as Console from "effect/Console"
import * as Effect from "effect/Effect"
import * as FileSystem from "effect/FileSystem"
import * as Path from "effect/Path"
import * as Schema from "effect/Schema"

import { digestMetadata } from "./digester/Digester.js"
import { generate } from "./generator/Generator.js"
import type { NamingOptions, NamingOverrides } from "./model/GeneratorConfig.js"
import { parseODataMetadata } from "./parser/XmlParser.js"

// ============================================================================
// Arguments and Options
// ============================================================================

const metadataPath = Argument.Path("metadata-path").pipe(
  Argument.withDescription("Path to OData metadata XML file")
)

const outputDir = Argument.Path("output-dir").pipe(
  Argument.withDescription("Directory for generated TypeScript files")
)

const serviceName = Flag.String("service-name").pipe(
  Flag.optional,
  Flag.withDescription("Override service name (defaults to EntityContainer name)")
)

const packageName = Flag.String("package-name").pipe(
  Flag.optional,
  Flag.withDescription("NPM package name (defaults to @template/<service-name>-effect)")
)

const force = Flag.Boolean("force").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Overwrite existing files")
)

const filesOnly = Flag.Boolean("files-only").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Generate only source files (no package.json, tsconfig, etc.) directly in output-dir")
)

const configOption = Flag.String("config").pipe(
  Flag.optional,
  Flag.withDescription(
    `Config as JSON string or path to JSON file. Options: { esmExtensions?: boolean, overrides?: NamingOverrides, naming?: { acronymAwareCamelCase?: boolean, smartSingularize?: boolean } }. Example: --config '{"esmExtensions": true}'`
  )
)

// ============================================================================
// Configuration
// ============================================================================

const Names = Schema.Record(Schema.String, Schema.String)

const NameOverride = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  properties: Schema.optionalKey(Names)
})

/**
 * Schema of the `--config` JSON. Unknown keys are rejected so that typos are reported.
 *
 * @since 1.4.0
 * @category config
 */
export const CliConfig = Schema.Struct({
  esmExtensions: Schema.optionalKey(Schema.Boolean),
  overrides: Schema.optionalKey(Schema.Struct({
    entities: Schema.optionalKey(Schema.Record(Schema.String, NameOverride)),
    complexTypes: Schema.optionalKey(Schema.Record(Schema.String, NameOverride)),
    operations: Schema.optionalKey(Schema.Record(
      Schema.String,
      Schema.Struct({ name: Schema.optionalKey(Schema.String), parameters: Schema.optionalKey(Names) })
    )),
    properties: Schema.optionalKey(Names)
  })),
  naming: Schema.optionalKey(Schema.Struct({
    acronymAwareCamelCase: Schema.optionalKey(Schema.Boolean),
    smartSingularize: Schema.optionalKey(Schema.Boolean)
  }))
})

/**
 * Decoded `--config` value.
 *
 * @since 1.4.0
 * @category config
 */
export interface CliConfig {
  readonly esmExtensions?: boolean
  readonly overrides?: NamingOverrides
  readonly naming?: NamingOptions
}

const userError = (userMessage: string, cause?: unknown) => new CliError.UserError({ cause, userMessage })

/**
 * Parse and validate the config, given as a JSON string or as a path to a JSON file.
 *
 * @since 1.4.0
 * @category config
 */
export const parseConfig = Effect.fn("parseConfig")(function*(configValue: string) {
  const trimmed = configValue.trim()
  let source = "--config"
  let text = trimmed
  if (!trimmed.startsWith("{")) {
    const fs = yield* FileSystem.FileSystem
    source = configValue
    yield* Console.log(`Loading config from: ${configValue}`)
    text = yield* fs.readFileString(configValue).pipe(
      Effect.mapError((error) => userError(`Failed to read config file ${configValue}: ${error.message}`, error))
    )
  }
  const json = yield* Effect.try({
    try: (): unknown => JSON.parse(text),
    catch: (error) =>
      userError(`Invalid JSON in ${source}: ${error instanceof Error ? error.message : String(error)}`, error)
  })
  const config: CliConfig = yield* Schema.decodeUnknownEffect(CliConfig)(json, { onExcessProperty: "error" }).pipe(
    Effect.mapError((error) => userError(`Invalid config in ${source}:\n${error.message}`, error))
  )
  return config
})

/**
 * Read the version of this package from its package.json.
 */
const readVersion = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  let directory = path.dirname(yield* path.fromFileUrl(new URL(import.meta.url)))
  for (let depth = 0; depth < 6; depth++) {
    const candidate = path.join(directory, "package.json")
    const manifest = yield* fs.readFileString(candidate).pipe(
      Effect.map((text): unknown => JSON.parse(text)),
      Effect.orElseSucceed(() => undefined)
    )
    if (
      typeof manifest === "object" && manifest !== null && "name" in manifest &&
      manifest.name === "@odata-effect/odata-effect-generator" && "version" in manifest &&
      typeof manifest.version === "string"
    ) {
      return manifest.version
    }
    directory = path.dirname(directory)
  }
  return "unknown"
})

// ============================================================================
// Generate Command
// ============================================================================

const generateCommand = Command.make(
  "generate",
  { metadataPath, outputDir, serviceName, packageName, force, filesOnly, configOption }
).pipe(
  Command.withDescription("Generate Effect OData client from metadata"),
  Command.withHandler(Effect.fn(function*(
    {
      configOption: cfgOption,
      filesOnly: onlyFiles,
      force: forceOverwrite,
      metadataPath: metaPath,
      outputDir: outDir,
      packageName: pkgName,
      serviceName: svcName
    }
  ) {
    const fs = yield* FileSystem.FileSystem

    // Load config if provided (JSON string or file path)
    const { esmExtensions, naming, overrides }: CliConfig = cfgOption._tag === "Some"
      ? yield* parseConfig(cfgOption.value)
      : {}

    yield* Console.log(`Reading metadata from: ${metaPath}`)

    // Read metadata file
    const metadataContent = yield* fs.readFileString(metaPath).pipe(
      Effect.mapError((error) => userError(`Failed to read metadata file ${metaPath}: ${error.message}`, error))
    )

    yield* Console.log("Parsing metadata...")

    // Parse XML
    const edmx = yield* parseODataMetadata(metadataContent).pipe(
      Effect.mapError((error) => userError(`${error.message}: ${String(error.cause)}`, error))
    )

    yield* Console.log("Digesting metadata...")

    // Digest metadata with optional overrides
    const dataModel = yield* digestMetadata(edmx, overrides, { naming }).pipe(
      Effect.mapError((error) => userError(`Failed to read metadata: ${error.message}`, error))
    )

    yield* Console.log(`Detected OData ${dataModel.version}`)
    yield* Console.log(`Namespace: ${dataModel.namespace}`)
    yield* Console.log(`Service: ${dataModel.serviceName}`)
    yield* Console.log(`Entity Types: ${dataModel.entityTypes.size}`)
    yield* Console.log(`Complex Types: ${dataModel.complexTypes.size}`)
    yield* Console.log(`Enum Types: ${dataModel.enumTypes.size}`)
    yield* Console.log(`Entity Sets: ${dataModel.entitySets.size}`)

    yield* Console.log(`\nGenerating code to: ${outDir}`)

    // Generate code
    const config = {
      outputDir: outDir,
      force: forceOverwrite,
      filesOnly: onlyFiles,
      overrides,
      esmExtensions,
      ...(svcName._tag === "Some" ? { serviceName: svcName.value } : {}),
      ...(pkgName._tag === "Some" ? { packageName: pkgName.value } : {})
    }
    yield* generate(dataModel, config)

    yield* Console.log("\nDone!")
  }))
)

// ============================================================================
// Root Command
// ============================================================================

const rootCommand = Command.make("odata-effect-gen").pipe(Command.withSubcommands([generateCommand]))

/**
 * CLI entry point.
 *
 * @since 1.0.0
 * @category cli
 */
export const cli = Effect.flatMap(readVersion, (version) => rootCommand.pipe(Command.run({ version })))
