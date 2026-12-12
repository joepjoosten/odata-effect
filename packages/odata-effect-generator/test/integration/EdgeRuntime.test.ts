import { describe, expect, it } from "@effect/vitest"
import { ODataSchema } from "@odata-effect/odata-effect"
import * as BigDecimal from "effect/BigDecimal"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { pipe } from "effect/Function"
import * as Schema from "effect/Schema"
import { digest, fixture, loader, run, sources } from "../utils/generated.js"

const GUID = "0b6a5b5c-2b4f-4bd2-8b8e-111111111111"
const root = "https://host/svc/"

type Fn = (...args: ReadonlyArray<unknown>) => Effect.Effect<unknown, unknown, never>

const load = (name: string) =>
  Effect.gen(function*() {
    const model = yield* digest(fixture(name))
    const { load } = loader(sources(model))
    const index = load("./index.js")
    return (symbol: string) => index[symbol] as Fn
  })

const failureTag = (exit: Exit.Exit<unknown, unknown>): string | undefined =>
  Exit.isFailure(exit) && exit.cause.reasons[0]?._tag === "Fail"
    ? (exit.cause.reasons[0].error as { readonly _tag: string })._tag
    : undefined

describe("generated V4 client", () => {
  it.effect("formats entity keys with their EDM types", () =>
    Effect.gen(function*() {
      const api = yield* load("edge-v4.xml")
      const thing = { ID: GUID, Tags: [] }
      const cases: ReadonlyArray<readonly [Effect.Effect<unknown, unknown, never>, string, unknown]> = [
        [api("getByIdThing")(GUID), `Things(${GUID})`, thing],
        [api("getByIdThing")({ iD: GUID }), `Things(${GUID})`, thing],
        [api("getByIdCounter")(9007199254740991), "Counters(9007199254740991)", { Big: "9007199254740991" }],
        [api("getByIdAmount")(1.5), "Amounts(1.5)", { Value: 1.5 }],
        [api("getByIdSwatch")("Red"), "Swatches(My.NS.Color'Red')", { Shade: "Red" }],
        [
          api("getByIdEvent")(DateTime.makeZonedUnsafe(Date.UTC(2024, 0, 2, 3, 4, 5), { timeZone: "UTC" })),
          "Events(2024-01-02T03%3A04%3A05.000%2B00%3A00)",
          { At: "2024-01-02T03:04:05Z" }
        ],
        [api("getByIdPart")({ serial: GUID, batch: "a b" }), `Parts(Serial=${GUID},Batch='a%20b')`, {
          Serial: GUID,
          Batch: "a b"
        }]
      ]
      for (const [effect, path, response] of cases) {
        const { exit, requests } = yield* run(effect, response)
        expect(Exit.isSuccess(exit)).toBe(true)
        expect(requests).toMatchObject([{ method: "GET", url: `${root}${path}` }])
      }
    }))

  it.effect("fails with typed errors for invalid keys and missing entities", () =>
    Effect.gen(function*() {
      const api = yield* load("edge-v4.xml")
      const invalid = yield* run(api("getByIdThing")("not-a-guid"))
      expect(failureTag(invalid.exit)).toBe("InvalidLiteralError")
      expect(invalid.requests).toEqual([])
      const missing = yield* run(api("getByIdThing")(GUID), { error: { code: "404", message: "missing" } }, 404)
      expect(failureTag(missing.exit)).toBe("EntityNotFoundError")
    }))

  it.effect("updates with etags, deletes and reads singletons", () =>
    Effect.gen(function*() {
      const api = yield* load("edge-v4.xml")
      const update = yield* run(api("updateThing")(GUID, { code: "c", total: 2 }, { etag: "W/\"1\"" }), {}, 204)
      expect(Exit.isSuccess(update.exit)).toBe(true)
      expect(update.requests).toMatchObject([{
        method: "PATCH",
        url: `${root}Things(${GUID})`,
        headers: { "if-match": "W/\"1\"" },
        body: { Code: "c", Total: 2 }
      }])
      const remove = yield* run(api("deleteThing")(GUID), {}, 204)
      expect(remove.requests).toMatchObject([{ method: "DELETE", url: `${root}Things(${GUID})` }])
      const current = yield* run(api("getCurrent")(), {
        ID: GUID,
        Tags: ["a", null],
        Total: "12",
        Rights: "Read,Write"
      })
      expect(current.requests).toMatchObject([{ method: "GET", url: `${root}Current` }])
      expect(current.exit).toEqual(
        Exit.succeed(expect.objectContaining({ iD: GUID, tags: ["a", null], total: 12, rights: "Read,Write" }))
      )
      const patch = yield* run(api("updateCurrent")({ code: null }), {}, 204)
      expect(patch.requests).toMatchObject([{ method: "PATCH", url: `${root}Current`, body: { Code: null } }])
    }))

  it.effect("invokes unbound and bound functions and actions", () =>
    Effect.gen(function*() {
      const api = yield* load("edge-v4.xml")
      const Operations = api("Operations") as unknown as Record<string, Fn>
      const byKey = api("byDerivedKey")(GUID) as unknown as (path: unknown) => string
      const at = DateTime.makeZonedUnsafe(Date.UTC(2024, 0, 2), { timeZone: "UTC" })
      const cases: ReadonlyArray<
        readonly [Effect.Effect<unknown, unknown, never>, string, string, unknown, unknown, unknown]
      > = [
        [Operations.find({ term: "x" }), "GET", "Search(Term='x')", undefined, { value: [] }, []],
        [
          Operations.findWithTermAndShade({ term: "x", shade: "Blue" }),
          "GET",
          "Search(Term='x',Shade=My.NS.Color'Blue')",
          undefined,
          { value: [] },
          []
        ],
        [Operations.byGuid({ id: GUID }), "GET", `ByGuid(Id=${GUID})`, undefined, { value: "42" }, 42],
        [Operations.count({ info: { label: "l" } }), "POST", "Count", { Info: { Label: "l" } }, { value: 3 }, 3],
        [Operations.deleteWithReason({ reason: "r" }), "POST", "Remove", { Reason: "r" }, {}, undefined],
        [
          Operations.rank(pipe(api("Things") as unknown, byKey), { weight: 2 }),
          "GET",
          `Things(${GUID})/My.NS.Rank(Weight=2)`,
          undefined,
          { value: 7 },
          7
        ],
        [
          Operations.archive(api("Things") as unknown, { before: at }),
          "POST",
          "Things/My.NS.Archive",
          { Before: "2024-01-02T00:00:00.000+00:00" },
          { value: 1 },
          1
        ]
      ]
      for (const [effect, method, path, body, response, result] of cases) {
        const { exit, requests } = yield* run(effect, response)
        expect(exit).toEqual(Exit.succeed(result))
        expect(requests).toEqual([expect.objectContaining({ method, url: `${root}${path}`, body })])
      }
    }))

  it.effect("formats query literals with the declared EDM types and decodes flags enums", () =>
    Effect.gen(function*() {
      const model = yield* digest(fixture("edge-v4.xml"))
      const { load } = loader(sources(model))
      const query = load("./QueryModels.js") as Record<string, Record<string, { eq: (v: unknown) => unknown }>>
      expect(String(query.qDerived.shade.eq("Red"))).toBe("Shade eq My.NS.Color'Red'")
      expect(String(query.qDerived.rights.eq("Read,Write"))).toBe("Rights eq My.NS.Access'Read,Write'")
      expect(String(query.qDerived.iD.eq(GUID))).toBe(`ID eq ${GUID}`)
      const models = load("./Models.js") as Record<string, Schema.Codec<unknown, unknown>>
      expect(Schema.decodeUnknownSync(models.Access)("Read, Write")).toBe("Read, Write")
      expect(Exit.isFailure(Schema.decodeUnknownExit(models.Access)("Read,Execute"))).toBe(true)
    }))
})

describe("generated V2 client", () => {
  it.effect("formats entity keys with V2 literal prefixes and suffixes", () =>
    Effect.gen(function*() {
      const api = yield* load("edge-v2.xml")
      const cases: ReadonlyArray<readonly [Effect.Effect<unknown, unknown, never>, string, unknown]> = [
        [api("getByIdOrder")(GUID), `Orders(guid'${GUID}')`, { d: { OrderID: GUID } }],
        [
          api("getByIdDay")(DateTime.makeUnsafe(Date.UTC(2024, 0, 2, 3, 4, 5))),
          "Days(datetime'2024-01-02T03%3A04%3A05.000')",
          { d: { Date: "/Date(1704164645000)/" } }
        ],
        [api("getByIdTicket")(ODataSchema.Int64.fromNumber(123)), "Tickets(123L)", { d: { Number: "123" } }],
        [api("getByIdRate")(BigDecimal.fromStringUnsafe("1.5")), "Rates(1.5M)", { d: { Value: "1.5" } }],
        [api("getByIdLine")({ orderID: GUID, pos: 2 }), `Lines(OrderID=guid'${GUID}',Pos=2)`, {
          d: { OrderID: GUID, Pos: 2 }
        }]
      ]
      for (const [effect, path, response] of cases) {
        const { exit, requests } = yield* run(effect, response)
        expect(Exit.isSuccess(exit)).toBe(true)
        expect(requests).toMatchObject([{ method: "GET", url: `${root}${path}` }])
      }
    }))

  it.effect("invokes function imports with their declared HTTP method", () =>
    Effect.gen(function*() {
      const api = yield* load("edge-v2.xml")
      const Operations = api("Operations") as unknown as Record<string, Fn>
      const release = yield* run(Operations.release({ orderID: GUID }), { d: { OrderID: GUID } })
      expect(release.requests).toMatchObject([{ method: "POST", url: `${root}Release?OrderID=guid'${GUID}'` }])
      expect(release.exit).toEqual(Exit.succeed(expect.objectContaining({ orderID: GUID })))
      const count = yield* run(
        Operations.countSince({
          since: DateTime.makeUnsafe(Date.UTC(2024, 0, 2)),
          min: ODataSchema.Int64.fromNumber(5)
        }),
        { d: { CountSince: 4 } }
      )
      expect(count.requests).toMatchObject([{
        method: "GET",
        url: `${root}CountSince?Since=datetime'2024-01-02T00%3A00%3A00.000'&Min=5L`
      }])
      expect(count.exit).toEqual(Exit.succeed(4))
      const ping = yield* run(Operations.ping(), {}, 204)
      expect(ping.requests).toMatchObject([{ method: "POST", url: `${root}Ping` }])
    }))
})
