import { expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import { ODataClientConfig } from "../src/Config.js"
import * as OData from "../src/OData.js"
import * as Sap from "../src/Sap.js"

interface Seen {
  readonly method: string
  readonly url: string
  readonly token: string | undefined
}

/**
 * Simulated SAP Gateway: hands out tokens on `X-CSRF-Token: Fetch` and rejects
 * modifying requests without the current token with `403` + `X-CSRF-Token: Required`.
 */
const gateway = (tokens: ReadonlyArray<string>) => {
  const seen: Array<Seen> = []
  let issued = 0
  let current: string | undefined
  const client = HttpClient.make((request, url) => {
    const token = request.headers["x-csrf-token"]
    seen.push({ method: request.method, url: url.toString(), token })
    const respond = (status: number, headers: Record<string, string> = {}, body: string | null = null) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status, headers })))
    if (token === "Fetch") {
      current = tokens[Math.min(issued++, tokens.length - 1)]
      return respond(200, { "x-csrf-token": current }, "{}")
    }
    if (request.method === "GET") return respond(200, {}, JSON.stringify({ d: { ID: 1 } }))
    if (token !== current) return respond(403, { "x-csrf-token": "Required" })
    return respond(204)
  })
  return {
    seen,
    client,
    expire: () => {
      current = "rotated"
    }
  }
}

const layer = (client: HttpClient.HttpClient) => {
  const config = Layer.succeed(ODataClientConfig, {
    baseUrl: "https://host",
    servicePath: "/sap/opu/odata/sap/SRV/",
    sapClient: "100"
  })
  return Layer.merge(
    config,
    Sap.layerCsrfProtection.pipe(Layer.provide(Layer.merge(config, Layer.succeed(HttpClient.HttpClient, client))))
  )
}

const Body = Schema.Struct({ Name: Schema.String })

it.effect("fetches the token once, from the service root, and sends it on modifying requests only", () => {
  const sap = gateway(["t1"])
  return Effect.gen(function*() {
    yield* OData.get("Products(1)", Schema.Struct({ ID: Schema.Number }))
    yield* OData.patch("Products(1)", { Name: "a" }, Body)
    yield* OData.del("Products(1)")
    expect(sap.seen.map((s) => [s.method, s.token])).toEqual([
      ["GET", undefined],
      ["GET", "Fetch"],
      ["POST", "t1"],
      ["DELETE", "t1"]
    ])
    expect(sap.seen[1].url).toBe("https://host/sap/opu/odata/sap/SRV/?sap-client=100")
  }).pipe(Effect.provide(layer(sap.client)))
})

it.effect("refreshes an expired token and retries the request once", () => {
  const sap = gateway(["t1", "t2"])
  return Effect.gen(function*() {
    yield* OData.patch("Products(1)", { Name: "a" }, Body)
    sap.expire()
    yield* OData.patch("Products(1)", { Name: "b" }, Body)
    expect(sap.seen.map((s) => s.token)).toEqual(["Fetch", "t1", "t1", "Fetch", "t2"])
  }).pipe(Effect.provide(layer(sap.client)))
})
