import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { vi } from "vitest"
import { generateIndex } from "../../src/generator/IndexGenerator.js"
import { generateModels } from "../../src/generator/ModelsGenerator.js"
import { generateNavigations } from "../../src/generator/NavigationGenerator.js"
import { generateOperations } from "../../src/generator/OperationsGenerator.js"
import { generateQueryModels } from "../../src/generator/QueryModelsGenerator.js"
import { generateServiceFns } from "../../src/generator/ServiceFnGenerator.js"
import type { DataModel } from "../../src/model/DataModel.js"
import { digest, fixture, sources, typeCheck } from "../utils/generated.js"

// Cold TypeScript programs block the event loop for several seconds on shared CI runners.
vi.setConfig({ testTimeout: 60_000 })

const legacySources = (model: DataModel): Record<string, string> => {
  const options = { esmExtensions: true }
  const operations = generateOperations(model, options).operationsFile
  return {
    "Models.ts": generateModels(model),
    "Services.ts": generateServiceFns(model, options).servicesFile.content,
    "QueryModels.ts": generateQueryModels(model, options),
    "PathBuilders.ts": generateNavigations(model, options).navigationFiles[0].content,
    ...(operations ? { "Operations.ts": operations.content } : {}),
    "index.ts": generateIndex(model, options)
  }
}

// Consumers exercise the generated signatures with the key and parameter types they declare.
const consumers: Record<string, string> = {
  "edge-v4.xml": `
import * as DateTime from "effect/DateTime"
import { pipe } from "effect/Function"
import {
  getByIdAmount, getByIdCounter, getByIdEvent, getByIdPart, getByIdSwatch, getCurrent, Operations,
  Things, byDerivedKey, qDerived, updateThing
} from "./index.js"
const at = DateTime.makeZonedUnsafe(0, { timeZone: "UTC" })
export const a = getByIdEvent(at)
export const b = getByIdEvent({ at })
export const c = getByIdCounter(9007199254740991)
export const d = getByIdAmount({ value: 1.5 })
export const e = getByIdSwatch("Red")
export const f = getByIdPart({ serial: "0b6a5b5c-2b4f-4bd2-8b8e-111111111111", batch: "x" })
export const g = updateThing("0b6a5b5c-2b4f-4bd2-8b8e-111111111111", { code: "c" }, { etag: "W/1" })
export const h = Operations.rank(pipe(Things, byDerivedKey("0b6a5b5c-2b4f-4bd2-8b8e-111111111111")), { weight: 1 })
export const i = Operations.archive(Things, { before: at })
export const j = Operations.findWithTermAndShade({ term: "t", shade: "Blue" })
export const k = getCurrent()
export const l = qDerived.rights.eq("Read,Write")
// @ts-expect-error A bound entity operation requires a single-entity path.
Operations.rank(Things, { weight: 1 })
`,
  "edge-v2.xml": `
import * as BigDecimal from "effect/BigDecimal"
import * as DateTime from "effect/DateTime"
import { ODataSchema } from "@odata-effect/odata-effect"
import { getByIdDay, getByIdLine, getByIdRate, getByIdTicket, Operations } from "./index.js"
export const a = getByIdDay(DateTime.makeUnsafe(0))
export const b = getByIdTicket(ODataSchema.Int64.fromNumber(1))
export const c = getByIdRate({ value: BigDecimal.fromNumberUnsafe(1.5) })
export const d = getByIdLine({ orderID: "0b6a5b5c-2b4f-4bd2-8b8e-111111111111", pos: 1 })
export const e = Operations.countSince({ since: DateTime.makeUnsafe(0), min: ODataSchema.Int64.fromNumber(5) })
export const f = Operations.delete_()
`
}

describe("edge-case metadata", () => {
  for (const name of ["edge-v4.xml", "edge-v2.xml"]) {
    for (const layout of ["granular", "legacy"] as const) {
      it.effect(`compiles generated ${name} (${layout})`, () =>
        Effect.gen(function*() {
          const model = yield* digest(fixture(name))
          const files = layout === "granular" ? sources(model) : legacySources(model)
          expect(typeCheck({ ...files, "Consumer.ts": consumers[name] })).toEqual([])
        }))
    }
  }

  it.effect("resolves aliases, type definitions, inheritance and EDMX 4.01", () =>
    Effect.gen(function*() {
      const model = yield* digest(fixture("edge-v4.xml"))
      expect(model.version).toBe("V4")
      const derived = model.entityTypes.get("My.NS.Derived")!
      expect(derived.baseType).toBe("My.NS.Base")
      expect(derived.keys.map((k) => k.odataName)).toEqual(["ID"])
      const property = (odataName: string) => derived.properties.find((p) => p.odataName === odataName)!
      expect(property("Code").edmType).toBe("Edm.String")
      expect(property("Code").typeMapping.effectSchema).toBe("Schema.String")
      expect(property("Shade").edmType).toBe("My.NS.Color")
      expect(property("OtherInfo").typeMapping.tsType).toBe("OtherA")
      expect(property("Info").typeMapping.tsType).toBe("A")
      expect(property("Total").typeMapping.effectSchema).toBe("ODataSchema.ODataV4Number")
      expect(model.entitySets.get("Things")!.entityTypeFqName).toBe("My.NS.Derived")
      expect(model.singletons.get("Current")!.typeFqName).toBe("My.NS.Derived")

      const v2 = yield* digest(fixture("edge-v2.xml"))
      const order = v2.entityTypes.get("Edge.V2.Order")!
      expect(order.navigationProperties[0]).toMatchObject({ targetFqName: "Edge.V2.Line", isCollection: true })
      expect(order.properties.find((p) => p.odataName === "Created")).toMatchObject({
        isCreatable: false,
        isUpdatable: false
      })
    }))

  it.effect("keeps the established collection shape and merges imports per module", () =>
    Effect.gen(function*() {
      const model = yield* digest(fixture("edge-v4.xml"))
      const derived = sources(model)["Models.Derived.ts"]
      // Collections decode as optional, nullable arrays with non-null elements, as in earlier releases.
      expect(derived).toContain("readonly tags?: ReadonlyArray<string> | null | undefined")
      expect(derived).toContain("tags: Schema.optional(Schema.NullOr(Schema.Array(Schema.String)))")
      expect(derived).toMatch(/parts: Schema\.optional\(Schema\.NullOr\(Schema\.Array\(/)
      const order = sources(yield* digest(fixture("edge-v2.xml")))["Models.Order.ts"]
      expect(order).toContain("import { OData, ODataSchema } from \"@odata-effect/odata-effect\"")
      expect(order.match(/from "@odata-effect\/odata-effect"/g)).toHaveLength(1)
    }))

  it.effect("allocates unique, valid identifiers and keeps valid names unchanged", () =>
    Effect.gen(function*() {
      const model = yield* digest(fixture("edge-v4.xml"))
      const typeName = (fqName: string) =>
        (model.entityTypes.get(fqName) ?? model.complexTypes.get(fqName) ?? model.enumTypes.get(fqName))!.name
      // Same simple name in two schemas: the main namespace keeps it.
      expect(typeName("My.NS.A")).toBe("A")
      expect(typeName("Other.A")).toBe("OtherA")
      // Names clashing with generated imports are qualified with their namespace.
      expect(typeName("My.NS.Schema")).toBe("MyNSSchema")
      expect(typeName("My.NS.Effect")).toBe("MyNSEffect")
      expect(typeName("My.NS.DateTime")).toBe("MyNSDateTime")
      // FooBar keeps its name; Foo_Bar keeps its underscore instead of colliding.
      expect(typeName("My.NS.FooBar")).toBe("FooBar")
      expect(typeName("My.NS.Foo_Bar")).toBe("Foo_Bar")
      expect(typeName("My.NS._1Thing")).toBe("_1Thing")
      expect(model.entityTypes.get("My.NS._1Thing")!.names.id).toBe("_1ThingId")
      const fooBar = model.entityTypes.get("My.NS.FooBar")!
      // Properties Foo_Bar and FooBar: FooBar needs no conversion and keeps fooBar.
      expect(fooBar.properties.map((p) => p.name)).toEqual(["id", "foo_Bar", "fooBar"])

      const service = (name: string) => model.entitySets.get(name)!.names.service
      expect(service("Product")).toBe("ProductService")
      expect(service("Products")).toBe("ProductsService")
      expect(service("Status")).toBe("StatuService")
      expect(service("Things")).toBe("ThingService")

      const operation = (predicate: (op: { odataName: string; parameters: ReadonlyArray<unknown> }) => boolean) =>
        [...model.operations.values()].filter(predicate).map((op) => op.name)
      expect(operation((op) => op.odataName === "Find")).toEqual(["find", "findWithTermAndShade"])
      expect(operation((op) => op.odataName === "delete")).toEqual(["deleteWithReason"])
      expect(operation((op) => op.odataName === "Rank")).toEqual(["rank", "partRank"])

      const v2 = yield* digest(fixture("edge-v2.xml"))
      expect([...v2.operations.values()].map((op) => op.name)).toEqual(["release", "countSince", "ping", "delete_"])
      expect([...v2.operations.values()].map((op) => op.httpMethod)).toEqual(["POST", "GET", "POST", "POST"])
    }))

  it.effect("offers acronym-aware camel case and smarter singularisation as opt-in naming", () =>
    Effect.gen(function*() {
      const model = yield* digest(fixture("edge-v2.xml"), undefined, {
        naming: { acronymAwareCamelCase: true, smartSingularize: true }
      })
      const order = model.entityTypes.get("Edge.V2.Order")!
      expect(order.properties[0].name).toBe("orderId")
      const v4 = yield* digest(fixture("edge-v4.xml"), undefined, { naming: { smartSingularize: true } })
      expect(v4.entitySets.get("Status")!.names.service).toBe("StatusService")
      expect(v4.entityTypes.get("My.NS.Derived")!.properties[0].name).toBe("iD")
    }))
})
