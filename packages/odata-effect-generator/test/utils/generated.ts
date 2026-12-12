/**
 * Helpers to type-check and execute generated sources in tests.
 */
import * as Runtime from "@odata-effect/odata-effect"
import * as PromiseRuntime from "@odata-effect/odata-effect-promise"
import * as Effect from "effect/Effect"
import * as Http from "effect/http"
import * as Schema from "effect/Schema"
import * as SchemaGetter from "effect/SchemaGetter"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import ts from "typescript"
import { digestMetadata, type DigestOptions } from "../../src/digester/Digester.js"
import { generateSourceFiles } from "../../src/generator/SourceFilesGenerator.js"
import type { DataModel } from "../../src/model/DataModel.js"
import type { NamingOverrides } from "../../src/model/GeneratorConfig.js"
import { parseODataMetadata } from "../../src/parser/XmlParser.js"

const root = path.resolve(__dirname, "../../../..")

/** Read a metadata fixture from test/resource. */
export const fixture = (name: string): string => fs.readFileSync(path.resolve(__dirname, "../resource", name), "utf8")

/** Parse and digest metadata. */
export const digest = (xml: string, overrides?: NamingOverrides, options?: DigestOptions) =>
  parseODataMetadata(xml).pipe(Effect.flatMap((edmx) => digestMetadata(edmx, overrides, options)))

/** Generate the granular source files, by file name. */
export const sources = (model: DataModel, esmExtensions = true): Record<string, string> =>
  Object.fromEntries(generateSourceFiles(model, { esmExtensions }).map((file) => [file.fileName, file.content]))

/**
 * Type-check files with the repository's strict compiler options against the
 * installed runtime packages and return the diagnostics.
 */
export const typeCheck = (files: Record<string, string>): Array<string> => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "odata-generated-"))
  try {
    fs.writeFileSync(path.join(directory, "package.json"), "{\"type\":\"module\"}")
    fs.symlinkSync(path.join(root, "node_modules"), path.join(directory, "node_modules"), "dir")
    const fileNames = Object.entries(files).map(([name, content]) => {
      const fileName = path.join(directory, name)
      fs.writeFileSync(fileName, content)
      return fileName
    })
    const config = ts.readConfigFile(path.join(root, "tsconfig.base.json"), ts.sys.readFile)
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
    const program = ts.createProgram(fileNames, {
      ...parsed.options,
      composite: false,
      incremental: false,
      noEmit: true,
      declaration: false,
      declarationMap: false
    })
    return ts.getPreEmitDiagnostics(program).map((d) =>
      `${d.file ? `${path.basename(d.file.fileName)}: ` : ""}${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`
    )
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

const externals: Record<string, object> = {
  "effect/Effect": Effect,
  "effect/Schema": Schema,
  "effect/SchemaGetter": SchemaGetter,
  "effect/http": Http,
  "@odata-effect/odata-effect": Runtime,
  "@odata-effect/odata-effect/Crud": Runtime.Crud,
  "@odata-effect/odata-effect/CrudV4": Runtime.CrudV4,
  "@odata-effect/odata-effect/OData": Runtime.OData,
  "@odata-effect/odata-effect/ODataV4": Runtime.ODataV4,
  "@odata-effect/odata-effect/Operations": Runtime.Operations,
  "@odata-effect/odata-effect/ODataUrlFormat": Runtime.ODataUrlFormat,
  "@odata-effect/odata-effect/QueryBuilder": Runtime.QueryBuilder,
  "@odata-effect/odata-effect-promise": PromiseRuntime
}

/**
 * Load generated modules (transpiled to CommonJS) with the real runtime packages.
 * Returns a loader for `./Module.js` specifiers and the list of loaded modules.
 */
export const loader = (files: Record<string, string>) => {
  const compiled = new Map(
    Object.entries(files).map(([name, content]) => [
      `./${name.replace(/\.ts$/, ".js")}`,
      ts.transpileModule(content, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
    ])
  )
  const cache = new Map<string, Record<string, unknown>>()
  const load = (id: string): Record<string, unknown> => {
    const external = externals[id]
    if (external) return external as Record<string, unknown>
    const cached = cache.get(id)
    if (cached) return cached
    const source = compiled.get(id)
    if (!source) throw new Error(`Unexpected import ${id}`)
    const exports: Record<string, unknown> = {}
    cache.set(id, exports)
    new Function("require", "exports", source)(load, exports)
    return exports
  }
  return { load, loaded: () => [...cache.keys()] }
}

/** A recorded HTTP request. */
export interface RecordedRequest {
  readonly method: string
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  readonly body: unknown
}

/**
 * Run an effect against a mocked HttpClient that records requests and answers
 * with the given JSON body.
 */
export const run = <A, E>(
  effect: Effect.Effect<A, E, Runtime.Config.ODataClientConfig | Http.HttpClient.HttpClient>,
  response: unknown = {},
  status = 200
) =>
  Effect.gen(function*() {
    const requests: Array<RecordedRequest> = []
    const client = Http.HttpClient.make((request) =>
      Effect.sync(() => {
        const body = request.body._tag === "Uint8Array"
          ? JSON.parse(new TextDecoder().decode(request.body.body))
          : undefined
        requests.push({ method: request.method, url: request.url, headers: request.headers, body })
        return Http.HttpClientResponse.fromWeb(
          request,
          new Response(status === 204 ? null : JSON.stringify(response), { status })
        )
      })
    )
    const exit = yield* Effect.exit(effect.pipe(
      Effect.provideService(Runtime.Config.ODataClientConfig, { baseUrl: "https://host", servicePath: "/svc/" }),
      Effect.provideService(Http.HttpClient.HttpClient, client)
    ))
    return { exit, requests }
  })
