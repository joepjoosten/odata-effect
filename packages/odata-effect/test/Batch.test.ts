import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import type * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as Schema from "effect/Schema"
import {
  type BatchChangeset,
  type BatchChangesetResponse,
  type BatchOperation,
  type BatchOperationResponse,
  type BatchRequest,
  type BatchResponse,
  batchResponseError,
  createBatchBuilder,
  executeBatchV2,
  executeBatchV4Json,
  executeBatchV4Multipart,
  extractBoundary,
  extractResponseBody,
  extractResponseBodyV2,
  findResponseById,
  getFailedResponses,
  isBatchSuccessful,
  parseBatchResponseV2,
  parseBatchResponseV4Json,
  serializeBatchV2,
  serializeBatchV4Json
} from "../src/Batch.js"
import type { ODataClientConfigService } from "../src/Config.js"

const config: ODataClientConfigService = { baseUrl: "https://host", servicePath: "/odata/" }

const crlf = (...lines: ReadonlyArray<string>) => lines.join("\r\n")

interface Captured {
  readonly request: HttpClientRequest.HttpClientRequest
  readonly url: string
  readonly body: string
}

const bodyText = (request: HttpClientRequest.HttpClientRequest): string =>
  request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : ""

/** A mock client that records requests and answers with `respond(captured)`. */
const mockClient = (respond: (captured: Captured) => Response) => {
  const captured: Array<Captured> = []
  const client = HttpClient.make((request, url) => {
    const entry = { request, url: url.toString(), body: bodyText(request) }
    captured.push(entry)
    return Effect.succeed(HttpClientResponse.fromWeb(request, respond(entry)))
  })
  return { client, captured }
}

const multipartResponse = (body: string, contentType = "multipart/mixed; boundary=b") =>
  new Response(body, { status: 202, headers: { "Content-Type": contentType } })

const ok = (id: string, status = 200, body: unknown = null): BatchResponse => ({
  id,
  status,
  statusText: "",
  headers: {},
  body
})

describe("Batch", () => {
  describe("BatchBuilder", () => {
    it("groups consecutive CUD calls into one implicit changeset and starts a new one after other operations", () => {
      const ops = createBatchBuilder()
        .post("A", 1)
        .patch("B", 2)
        .get("C")
        .delete("D")
        .beginChangeset()
        .put("E", 3)
        .endChangeset()
        .merge("F", 4)
        .build()

      expect(ops.map((op) => "type" in op ? `cs:${op.id}:${op.requests.map((r) => r.id).join(",")}` : op.id))
        .toEqual([
          "cs:changeset_1:request_1,request_2",
          "request_3",
          "cs:changeset_2:request_4",
          "cs:changeset_3:changeset_3_request_1",
          "cs:changeset_4:request_5"
        ])
    })

    it("never adds requests to an explicitly ended changeset", () => {
      const ops = createBatchBuilder()
        .beginChangeset()
        .post("A", {})
        .endChangeset()
        .post("B", {})
        .build() as ReadonlyArray<BatchChangeset>

      expect(ops).toHaveLength(2)
      expect(ops[0].requests.map((r) => r.url)).toEqual(["A"])
      expect(ops[1].requests.map((r) => r.url)).toEqual(["B"])
    })

    it("starts a new implicit changeset after addChangeset / addRequest", () => {
      const ops = createBatchBuilder()
        .addChangeset({ type: "changeset", id: "cs", requests: [{ method: "POST", url: "A" }] })
        .post("B", {})
        .addRequest({ method: "GET", url: "C" })
        .post("D", {})
        .build()

      expect(ops).toHaveLength(4)
    })
  })

  describe("serializeBatchV2", () => {
    it("writes the exact multipart structure with Content-IDs on every request part", () => {
      const ops = createBatchBuilder().get("Products").post("Products", { name: "Test" }).delete("/Products(1)").build()
      const { body, boundary } = serializeBatchV2(ops, "/odata")
      const cs = /boundary=(changeset_\S+)/.exec(body)![1]

      expect(body).toBe(
        crlf(
          `--${boundary}`,
          "Content-Type: application/http",
          "Content-Transfer-Encoding: binary",
          "Content-ID: request_1",
          "",
          "GET /odata/Products HTTP/1.1",
          "Accept: application/json",
          "",
          "",
          `--${boundary}`,
          `Content-Type: multipart/mixed; boundary=${cs}`,
          "",
          `--${cs}`,
          "Content-Type: application/http",
          "Content-Transfer-Encoding: binary",
          "Content-ID: request_2",
          "",
          "POST /odata/Products HTTP/1.1",
          "Accept: application/json",
          "Content-Type: application/json",
          "",
          "{\"name\":\"Test\"}",
          `--${cs}`,
          "Content-Type: application/http",
          "Content-Transfer-Encoding: binary",
          "Content-ID: request_3",
          "",
          "DELETE /odata/Products(1) HTTP/1.1",
          "Accept: application/json",
          "",
          "",
          `--${cs}--`,
          `--${boundary}--`,
          ""
        )
      )
    })

    it.each([
      [0, "0"],
      [false, "false"],
      ["", "\"\""],
      [null, "null"]
    ])("sends falsy body %j", (value, expected) => {
      const { body } = serializeBatchV2([{ id: "1", method: "PUT", url: "A", body: value }], "/s/")
      expect(body).toContain(crlf("Content-Type: application/json", "", expected, ""))
    })

    it("passes absolute URLs through and lets custom headers override defaults", () => {
      const { body } = serializeBatchV2([{
        method: "GET",
        url: "https://other/x/Products",
        headers: { accept: "application/atom+xml", "sap-language": "EN" }
      }], "/odata/")

      expect(body).toContain(
        crlf("GET https://other/x/Products HTTP/1.1", "accept: application/atom+xml", "sap-language: EN")
      )
      expect(body).not.toContain("Accept: application/json")
    })

    it("generates sequential ids, skipping ids already in use", () => {
      const ops: ReadonlyArray<BatchOperation> = [
        { method: "GET", url: "A" },
        { id: "1", method: "GET", url: "B" },
        { type: "changeset", requests: [{ method: "POST", url: "C", body: {} }] }
      ]
      const ids = [...serializeBatchV2(ops, "/").body.matchAll(/Content-ID: (\S+)/g)].map((m) => m[1])
      expect(ids).toEqual(["2", "1", "3"])
    })

    it.each<[string, ReadonlyArray<BatchOperation>]>([
      ["CR/LF in a header value", [{ method: "GET", url: "A", headers: { "X-A": "a\r\nX-Injected: 1" } }]],
      ["an invalid header name", [{ method: "GET", url: "A", headers: { "X A": "a" } }]],
      ["CR/LF in the URL", [{ method: "GET", url: "A HTTP/1.1\r\nX: y" }]],
      ["duplicate ids", [{ id: "x", method: "GET", url: "A" }, { id: "x", method: "GET", url: "B" }]]
    ])("rejects %s", (_, ops) => {
      expect(() => serializeBatchV2(ops, "/")).toThrow(expect.objectContaining({ _tag: "ODataError" }))
    })
  })

  describe("serializeBatchV4Json", () => {
    it("keeps request order, assigns atomicity groups and normalises URLs", () => {
      const ops = createBatchBuilder()
        .post("/Products", false)
        .get("https://other/Categories")
        .delete("Products(1)")
        .build()

      expect(serializeBatchV4Json(ops)).toEqual({
        requests: [
          {
            id: "request_1",
            method: "POST",
            url: "Products",
            headers: { "content-type": "application/json" },
            body: false,
            atomicityGroup: "changeset_1"
          },
          { id: "request_2", method: "GET", url: "https://other/Categories" },
          { id: "request_3", method: "DELETE", url: "Products(1)", atomicityGroup: "changeset_2" }
        ]
      })
    })
  })

  describe("parseBatchResponseV2", () => {
    it.each([
      ["multipart/mixed; boundary=b", "b"],
      ["multipart/mixed; boundary=\"cs 1\"", "cs 1"],
      ["multipart/mixed;boundary=\"a\\\"b\"; charset=utf-8", "a\"b"],
      ["application/json", undefined]
    ])("extractBoundary(%s)", (contentType, expected) => {
      expect(extractBoundary(contentType)).toBe(expected)
    })

    it("parses LF-only bodies, quoted changeset boundaries and status lines without reason phrase", () => {
      const text = [
        "--b",
        "Content-Type: application/http",
        "",
        "HTTP/1.1 204",
        "DataServiceVersion: 2.0",
        "",
        "",
        "--b",
        "Content-Type: multipart/mixed; boundary=\"cs1\"",
        "",
        "--cs1",
        "Content-Type: application/http",
        "Content-ID: 7",
        "",
        "HTTP/1.1 201 Created",
        "Content-Type: application/json",
        "",
        "{\"d\":{\"ID\":1}}",
        "--cs1--",
        "--b--"
      ].join("\n")

      expect(parseBatchResponseV2(text, "b")).toEqual([
        { id: "1", status: 204, statusText: "No Content", headers: { dataserviceversion: "2.0" }, body: null },
        {
          type: "changeset",
          id: "changeset_2",
          success: true,
          responses: [{
            id: "7",
            status: 201,
            statusText: "Created",
            headers: { "content-type": "application/json" },
            body: { d: { ID: 1 } }
          }]
        }
      ])
    })

    it("only splits on delimiters at the start of a line", () => {
      const text = crlf(
        "--b",
        "Content-Type: application/http",
        "",
        "HTTP/1.1 200 OK",
        "Content-Type: text/plain",
        "",
        "see --b and --b-- inline",
        "--bogus line",
        "--b--"
      )

      const [response] = parseBatchResponseV2(text, "b") as ReadonlyArray<BatchResponse>
      expect(response.body).toBe("see --b and --b-- inline\r\n--bogus line")
    })

    it.each([
      ["missing boundary", "nothing here"],
      ["missing close delimiter", crlf("--b", "Content-Type: application/http", "", "HTTP/1.1 200 OK", "")],
      ["invalid status line", crlf("--b", "Content-Type: application/http", "", "garbage", "--b--")]
    ])("throws ParseError on %s", (_, text) => {
      expect(() => parseBatchResponseV2(text, "b")).toThrow(expect.objectContaining({ _tag: "ParseError" }))
    })
  })

  describe("parseBatchResponseV4Json", () => {
    const response = {
      responses: [
        { id: "r1", status: 201, atomicityGroup: "g1" },
        { id: "r3", status: 200, body: { value: [] } },
        { id: "r2", status: 204, atomicityGroup: "g1" }
      ]
    }

    it("groups atomicity groups at the position of their first response", () => {
      expect(parseBatchResponseV4Json(response).map((r) => r.id)).toEqual(["g1", "r3"])
    })

    it("returns responses in request order when given the operations", () => {
      const ops: ReadonlyArray<BatchOperation> = [
        { id: "r3", method: "GET", url: "A" },
        {
          type: "changeset",
          id: "g1",
          requests: [{ id: "r2", method: "DELETE", url: "B" }, { id: "r1", method: "POST", url: "C", body: {} }]
        }
      ]
      const result = parseBatchResponseV4Json(response, ops)

      expect(result.map((r) => r.id)).toEqual(["r3", "g1"])
      expect((result[1] as BatchChangesetResponse).responses.map((r) => r.id)).toEqual(["r2", "r1"])
    })
  })

  describe("executeBatchV2", () => {
    it.effect("sends the batch and matches responses back by Content-ID and position", () =>
      Effect.gen(function*() {
        const { captured, client } = mockClient(() =>
          multipartResponse(
            crlf(
              "--batchresp",
              "Content-Type: application/http",
              "Content-Transfer-Encoding: binary",
              "",
              "HTTP/1.1 200 OK",
              "Content-Type: application/json",
              "",
              "{\"d\":{\"results\":[]}}",
              "--batchresp",
              "Content-Type: multipart/mixed; boundary=\"cs resp\"",
              "",
              "--cs resp",
              "Content-Type: application/http",
              "Content-ID: request_3",
              "",
              "HTTP/1.1 204",
              "",
              "",
              "--cs resp",
              "Content-Type: application/http",
              "Content-ID: request_2",
              "",
              "HTTP/1.1 201 Created",
              "Content-Type: application/json",
              "",
              "{\"d\":{\"ID\":1}}",
              "--cs resp--",
              "--batchresp--"
            ),
            "multipart/mixed; boundary=batchresp"
          )
        )
        const ops = createBatchBuilder().get("Products").post("Products", { ID: 1 }).delete("Products(2)").build()

        const result = yield* executeBatchV2(client, { ...config, sapClient: "100", useTunneling: true }, ops)

        expect(captured).toHaveLength(1)
        expect(captured[0].request.method).toBe("POST")
        expect(captured[0].request.headers["x-http-method"]).toBeUndefined()
        expect(captured[0].url).toBe("https://host/odata/$batch?sap-client=100")
        expect(captured[0].request.headers["content-type"]).toMatch(/^multipart\/mixed; boundary=batch_/)
        expect(captured[0].request.headers["accept"]).toBe("multipart/mixed")
        // inner requests keep their method even with useTunneling
        expect(captured[0].body).toContain("DELETE /odata/Products(2) HTTP/1.1")

        expect(result).toEqual([
          {
            id: "request_1",
            status: 200,
            statusText: "OK",
            headers: { "content-type": "application/json" },
            body: { d: { results: [] } }
          },
          {
            type: "changeset",
            id: "changeset_1",
            success: true,
            responses: [
              {
                id: "request_2",
                status: 201,
                statusText: "Created",
                headers: { "content-type": "application/json" },
                body: { d: { ID: 1 } }
              },
              { id: "request_3", status: 204, statusText: "No Content", headers: {}, body: null }
            ]
          }
        ])
        expect(isBatchSuccessful(result)).toBe(true)
      }))

    it.effect("reports a changeset rejected with a single error response for every request of the changeset", () =>
      Effect.gen(function*() {
        const { client } = mockClient(() =>
          multipartResponse(crlf(
            "--b",
            "Content-Type: application/http",
            "",
            "HTTP/1.1 400 Bad Request",
            "Content-Type: application/json",
            "",
            "{\"error\":{\"code\":\"E1\",\"message\":{\"lang\":\"en\",\"value\":\"Invalid\"}}}",
            "--b--"
          ))
        )
        const ops = createBatchBuilder().post("A", {}).post("B", {}).build()

        const [changeset] = (yield* executeBatchV2(client, config, ops)) as ReadonlyArray<BatchChangesetResponse>

        expect(changeset.success).toBe(false)
        expect(changeset.responses.map((r) => [r.id, r.status])).toEqual([["request_1", 400], ["request_2", 400]])
        const error = batchResponseError(findResponseById([changeset], "request_2")!)
        expect(error).toMatchObject({ _tag: "SapError", code: "E1", message: "Invalid", status: 400 })
      }))

    it.effect("reports failures inside a changeset", () =>
      Effect.gen(function*() {
        const { client } = mockClient(() =>
          multipartResponse(crlf(
            "--b",
            "Content-Type: multipart/mixed; boundary=c",
            "",
            "--c",
            "Content-Type: application/http",
            "",
            "HTTP/1.1 201 Created",
            "",
            "",
            "--c",
            "Content-Type: application/http",
            "",
            "HTTP/1.1 409 Conflict",
            "",
            "",
            "--c--",
            "--b--"
          ))
        )
        const ops = createBatchBuilder().post("A", {}).post("B", {}).build()

        const result = yield* executeBatchV2(client, config, ops)

        expect(isBatchSuccessful(result)).toBe(false)
        expect(getFailedResponses(result).map((r) => r.id)).toEqual(["request_2"])
      }))

    it.effect("accepts fewer responses only after a failure", () =>
      Effect.gen(function*() {
        const part = (status: string) => crlf("--b", "Content-Type: application/http", "", `HTTP/1.1 ${status}`, "", "")
        const ops = createBatchBuilder().get("A").get("B").build()
        const run = (body: string) => executeBatchV2(mockClient(() => multipartResponse(body)).client, config, ops)

        const stopped = yield* run(part("404 Not Found") + "\r\n--b--")
        expect(stopped.map((r) => r.id)).toEqual(["request_1"])

        const tooFew = yield* Effect.flip(run(part("200 OK") + "\r\n--b--"))
        expect(tooFew).toMatchObject({ _tag: "ParseError", message: expect.stringContaining("1 response(s)") })

        const tooMany = yield* Effect.flip(
          run([part("200 OK"), part("200 OK"), part("200 OK")].join("\r\n") + "\r\n--b--")
        )
        expect(tooMany._tag).toBe("ParseError")
      }))

    it.effect("fails with the status and SAP error of a failed $batch request", () =>
      Effect.gen(function*() {
        const { client } = mockClient(() =>
          new Response(JSON.stringify({ error: { code: "AUTH", message: { lang: "en", value: "No auth" } } }), {
            status: 403,
            headers: { "Content-Type": "application/json" }
          })
        )

        const error = yield* Effect.flip(executeBatchV2(client, config, createBatchBuilder().get("A").build()))

        expect(error).toMatchObject({ _tag: "SapError", code: "AUTH", status: 403 })
      }))

    it.effect("rejects empty batches and header injection before sending", () =>
      Effect.gen(function*() {
        const { captured, client } = mockClient(() => multipartResponse(""))

        const empty = yield* Effect.flip(executeBatchV2(client, config, []))
        const injected = yield* Effect.flip(
          executeBatchV2(client, config, [{ method: "GET", url: "A", headers: { X: "1\nY: 2" } }])
        )

        expect(empty._tag).toBe("ODataError")
        expect(injected._tag).toBe("ODataError")
        expect(captured).toHaveLength(0)
      }))
  })

  describe("executeBatchV4Multipart", () => {
    it.effect("sends OData-Version and Content-IDs inside changesets, honours continueOnError", () =>
      Effect.gen(function*() {
        const { captured, client } = mockClient(() =>
          multipartResponse(
            crlf(
              "--r",
              "Content-Type: multipart/mixed; boundary=c",
              "",
              "--c",
              "Content-Type: application/http",
              "Content-ID: x",
              "",
              "HTTP/1.1 201 Created",
              "OData-Version: 4.0",
              "",
              "{\"ID\":1}",
              "--c--",
              "--r--"
            ),
            "multipart/mixed;boundary=r"
          )
        )
        const ops: ReadonlyArray<BatchOperation> = [
          { type: "changeset", id: "cs", requests: [{ id: "x", method: "POST", url: "People", body: { ID: 1 } }] }
        ]

        const result = yield* executeBatchV4Multipart(client, config, ops, { continueOnError: true })

        expect(captured[0].request.headers["odata-version"]).toBe("4.0")
        expect(captured[0].request.headers["prefer"]).toBe("odata.continue-on-error")
        expect(captured[0].body).toMatch(
          /--changeset_\S+\r\nContent-Type: application\/http\r\nContent-Transfer-Encoding: binary\r\nContent-ID: x\r\n/
        )
        expect(findResponseById(result, "x")?.body).toEqual({ ID: 1 })
        expect(result[0]).toMatchObject({ type: "changeset", id: "cs", success: true })
      }))

    it.effect("fails with an ODataError carrying the V4 error payload", () =>
      Effect.gen(function*() {
        const { client } = mockClient(() =>
          new Response(JSON.stringify({ error: { code: "BAD", message: "Malformed" } }), { status: 400 })
        )

        const error = yield* Effect.flip(executeBatchV4Multipart(client, config, [{ method: "GET", url: "A" }]))

        expect(error).toMatchObject({ _tag: "ODataError", code: "BAD", status: 400 })
      }))
  })

  describe("executeBatchV4Json", () => {
    it.effect("sends the JSON batch and returns responses in request order", () =>
      Effect.gen(function*() {
        const { captured, client } = mockClient(() =>
          Response.json({
            responses: [
              { id: "request_2", status: 201, atomicityGroup: "changeset_1", body: { ID: 1 } },
              { id: "request_1", status: 200, headers: { "Content-Type": "application/json" }, body: { value: [] } },
              { id: "request_3", status: 204, atomicityGroup: "changeset_1" }
            ]
          })
        )
        const ops = createBatchBuilder().get("People").post("People", { ID: 1 }).delete("People(2)").build()

        const result = yield* executeBatchV4Json(client, config, ops)

        expect(captured[0].url).toBe("https://host/odata/$batch")
        expect(captured[0].request.headers["content-type"]).toBe("application/json")
        expect(captured[0].request.headers["odata-version"]).toBe("4.0")
        expect(JSON.parse(captured[0].body).requests.map((r: BatchRequest) => r.id)).toEqual([
          "request_1",
          "request_2",
          "request_3"
        ])
        expect(result).toEqual<ReadonlyArray<BatchOperationResponse>>([
          {
            id: "request_1",
            status: 200,
            statusText: "OK",
            headers: { "content-type": "application/json" },
            body: { value: [] }
          },
          {
            type: "changeset",
            id: "changeset_1",
            success: true,
            responses: [
              { id: "request_2", status: 201, statusText: "Created", headers: {}, body: { ID: 1 } },
              { id: "request_3", status: 204, statusText: "No Content", headers: {}, body: null }
            ]
          }
        ])
      }))

    it.effect.each([
      ["missing responses", [{ id: "request_1", status: 200 }]],
      ["unknown ids", [{ id: "request_1", status: 200 }, { id: "zzz", status: 200 }]],
      ["invalid payload", [{ id: 1 }]]
    ])("fails with ParseError on %s", ([_, responses]) =>
      Effect.gen(function*() {
        const { client } = mockClient(() => Response.json({ responses }))
        const ops = createBatchBuilder().get("A").get("B").build()

        const error = yield* Effect.flip(executeBatchV4Json(client, config, ops))

        expect(error._tag).toBe("ParseError")
      }))
  })

  describe("helpers", () => {
    it("isBatchSuccessful is false for an empty list", () => {
      expect(isBatchSuccessful([])).toBe(false)
      expect(isBatchSuccessful([ok("a"), ok("b", 204)])).toBe(true)
      expect(isBatchSuccessful([ok("a"), ok("b", 400)])).toBe(false)
    })

    it("findResponseById and getFailedResponses look inside changesets", () => {
      const responses: ReadonlyArray<BatchOperationResponse> = [
        ok("a"),
        { type: "changeset", id: "cs", success: false, responses: [ok("b", 201), ok("c", 409)] }
      ]
      expect(findResponseById(responses, "b")?.status).toBe(201)
      expect(findResponseById(responses, "x")).toBeUndefined()
      expect(getFailedResponses(responses).map((r) => r.id)).toEqual(["c"])
    })

    it("batchResponseError reads V4 error payloads", () => {
      const error = batchResponseError(ok("a", 404, { error: { code: "NF", message: "Not found" } }), {
        sapErrors: false
      })
      expect(error).toMatchObject({ _tag: "ODataError", code: "NF", status: 404 })
    })

    it.effect("extractResponseBody / extractResponseBodyV2 decode with a schema", () =>
      Effect.gen(function*() {
        const S = Schema.Struct({ id: Schema.String })

        expect(yield* extractResponseBody(ok("a", 200, { id: "1" }), S)).toEqual({ id: "1" })
        expect(yield* extractResponseBodyV2(ok("a", 200, { d: { id: "2" } }), S)).toEqual({ id: "2" })
        const error = yield* Effect.flip(extractResponseBody(ok("a", 200, { id: 1 }), S))
        expect(error._tag).toBe("ParseError")
      }))
  })
})
