import { describe, expect, it } from "@effect/vitest"
import * as DateTime from "effect/DateTime"
import * as Effect from "effect/Effect"
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "effect/http"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import { ODataClientConfig, type ODataClientConfigService } from "../src/Config.js"
import * as Crud from "../src/Crud.js"
import * as CrudV4 from "../src/CrudV4.js"
import * as OData from "../src/OData.js"
import * as ODataV4 from "../src/ODataV4.js"
import * as Operations from "../src/Operations.js"

interface Recorded {
  readonly method: string
  readonly url: string
  readonly headers: Record<string, string>
  readonly body: string | undefined
}

type Reply = { readonly status?: number; readonly body?: unknown; readonly headers?: Record<string, string> }

const bodyText = (request: HttpClientRequest.HttpClientRequest): string | undefined =>
  request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : undefined

/** A mock HttpClient that records requests and answers from a queue (last reply repeats). */
const recorder = (...replies: ReadonlyArray<Reply>) => {
  const requests: Array<Recorded> = []
  const client = HttpClient.make((request, url) => {
    requests.push({
      method: request.method,
      url: url.toString(),
      headers: { ...request.headers },
      body: bodyText(request)
    })
    const reply = replies[Math.min(requests.length - 1, replies.length - 1)] ?? {}
    const payload = reply.body === undefined
      ? null
      : typeof reply.body === "string"
      ? reply.body
      : JSON.stringify(reply.body)
    return Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(payload, { status: reply.status ?? 200, headers: reply.headers ?? {} })
      )
    )
  })
  return { requests, client }
}

const config: ODataClientConfigService = { baseUrl: "https://host/", servicePath: "sap/opu/odata/sap/SRV" }
const provide = (client: HttpClient.HttpClient, overrides: Partial<ODataClientConfigService> = {}) =>
  Effect.provide(Layer.merge(
    Layer.succeed(ODataClientConfig, { ...config, ...overrides }),
    Layer.succeed(HttpClient.HttpClient, client)
  ))

const Row = Schema.Struct({ ID: Schema.Number })
const root = "https://host/sap/opu/odata/sap/SRV/"

describe("URL handling", () => {
  it.effect("normalizes slashes between baseUrl, servicePath and path", () => {
    const { client, requests } = recorder({ body: { d: { ID: 1 } } })
    return OData.get("/Products(1)", Row).pipe(
      provide(client),
      Effect.map(() => expect(requests[0].url).toBe(`${root}Products(1)`))
    )
  })

  it.effect("adds sap-client to every request", () => {
    const { client, requests } = recorder({ body: { d: { results: [] } } })
    return OData.getCollection("Products", Row, { $top: 1 }).pipe(
      provide(client, { sapClient: "100" }),
      Effect.map(() => {
        const url = new URL(requests[0].url)
        expect(url.searchParams.get("sap-client")).toBe("100")
        expect(url.searchParams.get("$top")).toBe("1")
      })
    )
  })

  it.effect("V2 $count is sent as $inlinecount=allpages", () => {
    const { client, requests } = recorder({ body: { d: { results: [], __count: "3" } } })
    return OData.getCollectionPaged("Products", Row, { $count: true }).pipe(
      provide(client),
      Effect.map((page) => {
        expect(new URL(requests[0].url).searchParams.get("$inlinecount")).toBe("allpages")
        expect(page.count).toBe(3)
      })
    )
  })

  it.effect("resolves deferred links with an internal host name against the configured service root", () => {
    const { client, requests } = recorder({ body: { d: { ID: 7 } } })
    return OData.expandDeferred(
      { __deferred: { uri: "http://internal-host:8000/sap/opu/odata/sap/SRV/Products(7)/Supplier" } },
      Row
    ).pipe(
      provide(client),
      Effect.map(() => expect(requests[0].url).toBe(`${root}Products(7)/Supplier`))
    )
  })

  it("extractRelativePath keeps the query string and leaves foreign links alone", () => {
    expect(
      OData.extractRelativePath(
        "http://other/sap/opu/odata/sap/SRV/Products?$skiptoken=5",
        "https://host",
        "/sap/opu/odata/sap/SRV/"
      )
    )
      .toBe("Products?$skiptoken=5")
    expect(OData.extractRelativePath("https://elsewhere/x/y", "https://host", "/sap/opu/odata/sap/SRV/"))
      .toBe("https://elsewhere/x/y")
  })
})

describe("pagination", () => {
  it.effect("V2 streamCollection follows absolute __next links via the configured root", () => {
    const { client, requests } = recorder(
      { body: { d: { results: [{ ID: 1 }], __next: "http://internal/sap/opu/odata/sap/SRV/Products?$skiptoken=1" } } },
      { body: { d: { results: [{ ID: 2 }] } } }
    )
    return OData.streamCollection("Products", Row).pipe(
      Stream.runCollect,
      provide(client),
      Effect.map((rows) => {
        expect(rows).toEqual([{ ID: 1 }, { ID: 2 }])
        expect(requests.map((r) => r.url)).toEqual([`${root}Products`, `${root}Products?$skiptoken=1`])
      })
    )
  })

  it.effect("V4 streamCollection follows @odata.nextLink", () => {
    const { client, requests } = recorder(
      { body: { value: [{ ID: 1 }], "@odata.nextLink": `${root}People?$skiptoken=x` } },
      { body: { value: [{ ID: 2 }], "@odata.count": "2" } }
    )
    return ODataV4.streamCollection("People", Row).pipe(
      Stream.runCollect,
      provide(client),
      Effect.map((rows) => {
        expect(rows).toEqual([{ ID: 1 }, { ID: 2 }])
        expect(requests[1].url).toBe(`${root}People?$skiptoken=x`)
        expect(requests[1].headers["odata-version"]).toBe("4.0")
      })
    )
  })

  it.effect("V4 accepts @odata.count as a string (IEEE754Compatible)", () => {
    const { client } = recorder({ body: { value: [], "@odata.count": "42" } })
    return ODataV4.getCollectionPaged("People", Row, { $count: true }).pipe(
      provide(client),
      Effect.map((page) => expect(page.count).toBe(42))
    )
  })
})

describe("writes", () => {
  const Body = Schema.Struct({ Name: Schema.String })

  for (
    const [name, run, method, tunneledAs] of [
      ["V2 patch", () => OData.patch("P(1)", { Name: "x" }, Body), "POST", "MERGE"],
      ["V2 put", () => OData.put("P(1)", { Name: "x" }, Body), "PUT", "PUT"],
      ["V2 delete", () => OData.del("P(1)"), "DELETE", "DELETE"],
      ["V4 patch", () => ODataV4.patch("P(1)", { Name: "x" }, Body), "PATCH", "PATCH"],
      ["V4 put", () => ODataV4.put("P(1)", { Name: "x" }, Body), "PUT", "PUT"],
      ["V4 delete", () => ODataV4.del("P(1)"), "DELETE", "DELETE"]
    ] as const
  ) {
    it.effect(`${name} uses ${method}, or POST + X-HTTP-Method when tunneling`, () => {
      const plain = recorder({ status: 204 })
      const tunneled = recorder({ status: 204 })
      return Effect.gen(function*() {
        yield* run().pipe(provide(plain.client))
        yield* run().pipe(provide(tunneled.client, { useTunneling: true }))
        expect(plain.requests[0].method).toBe(method)
        expect(tunneled.requests[0].method).toBe("POST")
        expect(tunneled.requests[0].headers["x-http-method"]).toBe(tunneledAs)
      })
    })
  }

  it.effect("V4 Prefer header uses the standard preference names", () => {
    const { client, requests } = recorder({ status: 204 })
    return ODataV4.patch("P(1)", { Name: "x" }, Body, {
      etag: "W/\"1\"",
      prefer: { return: "minimal", maxPageSize: 50, trackChanges: true, includeCount: true }
    }).pipe(
      provide(client),
      Effect.map(() => {
        expect(requests[0].headers["prefer"]).toBe("return=minimal, odata.maxpagesize=50, odata.track-changes")
        expect(requests[0].headers["if-match"]).toBe("W/\"1\"")
      })
    )
  })
})

describe("errors", () => {
  it.effect("SAP payloads with missing optional fields still become SapError", () => {
    const body = {
      error: {
        code: "ZMSG/001",
        message: { value: "Order is locked" },
        innererror: { errordetails: [{ code: "ZMSG/001", message: "Order is locked" }] }
      }
    }
    const { client } = recorder({ status: 400, body })
    return OData.get("Orders(1)", Row).pipe(
      Effect.flip,
      provide(client),
      Effect.map((error) => {
        expect(error).toMatchObject({ _tag: "SapError", code: "ZMSG/001", message: "Order is locked", status: 400 })
        expect(error._tag === "SapError" && error.details?.[0].code).toBe("ZMSG/001")
      })
    )
  })

  it.effect("V4 payloads become ODataError with code and details", () => {
    const body = { error: { code: "E1", message: "Bad", details: [{ code: "E2", message: "Field", target: "Name" }] } }
    const { client } = recorder({ status: 400, body })
    return ODataV4.get("People('x')", Row).pipe(
      Effect.flip,
      provide(client),
      Effect.map((error) =>
        expect(error).toMatchObject({
          _tag: "ODataError",
          code: "E1",
          status: 400,
          details: [{ code: "E2", message: "Field", target: "Name" }]
        })
      )
    )
  })
})

describe("operations", () => {
  const cfg: ODataClientConfigService = { baseUrl: "https://host", servicePath: "/srv/" }

  it("escapes quotes and encodes reserved characters in V2 parameters", () => {
    const zoned = DateTime.setZone(DateTime.makeUnsafe(0), DateTime.zoneMakeOffset(3_600_000))
    expect(Operations.buildFunctionImportUrl("F", { Name: "O'Brien & Co #1+2", At: zoned, Skip: undefined }))
      .toBe("F?Name='O''Brien%20%26%20Co%20%231%2B2'&At=datetimeoffset'1970-01-01T01:00:00.000%2B01:00'")
  })

  it("encodes parameter names and applies parameter types", () => {
    const guid = "0b6a6c14-6e65-4e52-9e1b-2b3c4d5e6f70"
    expect(Operations.buildFunctionImportUrl("F", { "a&b": 1, ID: guid }, { parameterTypes: { ID: "Edm.Guid" } }))
      .toBe(`F?a%26b=1&ID=guid'${guid}'`)
    expect(Operations.buildV4FunctionUrl("F", { Name: "O'Brien", ID: guid }, { parameterTypes: { ID: "Edm.Guid" } }))
      .toBe(`F(Name='O''Brien',ID=${guid})`)
  })

  it.effect("invalid parameters fail the effect with InvalidLiteralError instead of throwing", () => {
    const { client, requests } = recorder({ body: {} })
    return Operations.executeFunctionImportVoid(client, cfg, "F", { ID: "nope" }, {
      parameterTypes: { ID: "Edm.Guid" }
    }).pipe(
      Effect.flip,
      Effect.map((error) => {
        expect(error._tag).toBe("InvalidLiteralError")
        expect(requests).toHaveLength(0)
      })
    )
  })

  it.effect("V2 function imports honour the declared HTTP method", () => {
    const { client, requests } = recorder({ body: { d: { ID: 1 } } })
    return Operations.executeFunctionImportEntity(client, cfg, "Approve", Row, { ID: 1 }, { method: "POST" }).pipe(
      Effect.map(() => {
        expect(requests[0].method).toBe("POST")
        expect(requests[0].url).toBe("https://host/srv/Approve?ID=1")
      })
    )
  })

  it.effect("V4 actions send a body without a schema, and primitive actions POST", () => {
    const { client, requests } = recorder({ status: 204 }, { body: { value: 3 } })
    return Effect.gen(function*() {
      yield* Operations.executeV4ActionVoid(client, cfg, "Reset", { reason: "x", count: 0 })
      const value = yield* Operations.executeV4ActionPrimitive(client, cfg, "Count", Schema.Number, { flag: false })
      expect(requests[0]).toMatchObject({ method: "POST", body: JSON.stringify({ reason: "x", count: 0 }) })
      expect(requests[1]).toMatchObject({ method: "POST", body: JSON.stringify({ flag: false }) })
      expect(value).toBe(3)
    })
  })
})

describe("CRUD", () => {
  const Product = Schema.Struct({ ID: Schema.String, Name: Schema.String })
  const Editable = Schema.Struct({ Name: Schema.String })
  const guid = "0b6a6c14-6e65-4e52-9e1b-2b3c4d5e6f70"
  const service = Crud.crud({
    path: "Products",
    entityType: "Product",
    schema: Product,
    editableSchema: Editable,
    keyTypes: { ID: "Edm.Guid" },
    idToKey: (id: string) => ({ ID: id })
  })
  const serviceV4 = CrudV4.crud({
    path: "Products",
    schema: Product,
    editableSchema: Editable,
    keyTypes: { ID: "Edm.Guid" },
    idToKey: (id: string) => ({ ID: id })
  })

  it.effect("formats typed keys", () => {
    const v2 = recorder({ body: { d: { ID: guid, Name: "x" } } })
    const v4 = recorder({ body: { ID: guid, Name: "x" } })
    return Effect.gen(function*() {
      yield* service.getById(guid).pipe(provide(v2.client))
      yield* serviceV4.getById(guid).pipe(provide(v4.client))
      expect(v2.requests[0].url).toBe(`${root}Products(guid'${guid}')`)
      expect(v4.requests[0].url).toBe(`${root}Products(${guid})`)
    })
  })

  it.effect("getById fails with EntityNotFoundError on 404", () => {
    const { client } = recorder({ status: 404, body: "" })
    return service.getById(guid).pipe(
      Effect.flip,
      provide(client),
      Effect.map((error) => expect(error).toMatchObject({ _tag: "EntityNotFoundError", entityType: "Product" }))
    )
  })

  it.effect("malformed keys fail with InvalidLiteralError before any request", () => {
    const { client, requests } = recorder({ status: 204 })
    return service.delete("not-a-guid").pipe(
      Effect.flip,
      provide(client),
      Effect.map((error) => {
        expect(error._tag).toBe("InvalidLiteralError")
        expect(requests).toHaveLength(0)
      })
    )
  })

  it.effect("update and delete pass If-Match", () => {
    const { client, requests } = recorder({ status: 204 })
    return Effect.gen(function*() {
      yield* service.update(guid, { Name: "y" }, { etag: "W/\"2\"" })
      yield* serviceV4.delete(guid, { forceUpdate: true })
      expect(requests[0]).toMatchObject({ method: "POST", body: JSON.stringify({ Name: "y" }) })
      expect(requests[0].headers["x-http-method"]).toBe("MERGE")
      expect(requests[0].headers["if-match"]).toBe("W/\"2\"")
      expect(requests[1].headers["if-match"]).toBe("*")
    }).pipe(provide(client))
  })
})
