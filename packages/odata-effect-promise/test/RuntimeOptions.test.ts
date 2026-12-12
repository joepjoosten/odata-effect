import { OData } from "@odata-effect/odata-effect"
import * as Effect from "effect/Effect"
import * as HttpClient from "effect/http/HttpClient"
import * as HttpClientResponse from "effect/http/HttpClientResponse"
import * as Layer from "effect/Layer"
import { expect, it } from "vitest"
import { createODataRuntime } from "../src/index.js"

it("passes tunneling, sap-client and CSRF protection through to the core client", async () => {
  const seen: Array<{ method: string; url: string; headers: Record<string, string> }> = []
  const client = HttpClient.make((request, url) => {
    seen.push({ method: request.method, url: url.toString(), headers: { ...request.headers } })
    const headers: Record<string, string> = request.headers["x-csrf-token"] === "Fetch" ? { "x-csrf-token": "tok" } : {}
    return Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 204, headers })))
  })
  const runtime = createODataRuntime(
    { baseUrl: "https://host", servicePath: "/srv/", useTunneling: true, sapClient: "200" },
    Layer.succeed(HttpClient.HttpClient, client),
    { csrfProtection: true }
  )
  try {
    await runtime.runPromise(OData.del("Products(1)"))
    expect(seen.map((s) => [s.method, s.headers["x-csrf-token"]])).toEqual([["GET", "Fetch"], ["POST", "tok"]])
    expect(seen[1].headers["x-http-method"]).toBe("DELETE")
    expect(new URL(seen[1].url).searchParams.get("sap-client")).toBe("200")
  } finally {
    await runtime.dispose()
  }
})
