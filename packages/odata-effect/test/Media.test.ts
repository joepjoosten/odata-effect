import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import { HttpClient, HttpClientResponse } from "effect/http"
import type * as HttpClientRequest from "effect/http/HttpClientRequest"
import * as Schema from "effect/Schema"
import type { ODataClientConfigService } from "../src/Config.js"
import {
  buildMediaPropertyPath,
  buildMediaValuePath,
  contentDispositionAttachment,
  deleteMediaV2,
  deleteMediaV4,
  encodeSlug,
  getContentTypeFromExtension,
  getExtensionFromContentType,
  getMediaStreamV2,
  getMediaStreamV4,
  getMediaV2,
  getMediaV4,
  isBinaryContentType,
  updateMediaV2,
  updateMediaV4,
  uploadMediaV2,
  uploadMediaV4
} from "../src/Media.js"

// Test configurations
const v2Config = {
  baseUrl: "https://test-server.com",
  servicePath: "/sap/opu/odata/sap/TEST_SRV/"
}

const v4Config = {
  baseUrl: "https://test-server.com",
  servicePath: "/odata/v4/"
}

// Helper to create mock HTTP client
const createMockClient = (
  handler: (request: HttpClientRequest.HttpClientRequest) => Effect.Effect<HttpClientResponse.HttpClientResponse>
) => HttpClient.make(handler)

describe("Media", () => {
  describe("Helper Functions", () => {
    it("builds media paths", () => {
      expect(buildMediaValuePath("Attachments('123')")).toBe("Attachments('123')/$value")
      expect(buildMediaValuePath("Attachments('123')/$value")).toBe("Attachments('123')/$value")
      expect(buildMediaPropertyPath("Products('1')", "Image")).toBe("Products('1')/Image/$value")
    })

    it.each([
      ["application/octet-stream", true],
      ["image/png", true],
      ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", true],
      ["text/plain", false],
      ["application/json", false]
    ])("isBinaryContentType(%s) = %s", (contentType, expected) => {
      expect(isBinaryContentType(contentType)).toBe(expected)
    })

    it("maps between extensions and content types", () => {
      expect(getExtensionFromContentType("application/json; charset=utf-8")).toBe("json")
      expect(getExtensionFromContentType("application/unknown")).toBeUndefined()
      expect(getContentTypeFromExtension(".PDF")).toBe("application/pdf")
      expect(getContentTypeFromExtension("xyz")).toBe("application/octet-stream")
    })

    it.each([
      ["document.pdf", "document.pdf"],
      ["100% done.pdf", "100%25 done.pdf"],
      ["Größe €.pdf", "Gr%C3%B6%C3%9Fe %E2%82%AC.pdf"],
      ["a\r\nb", "a%0D%0Ab"]
    ])("encodeSlug(%j) = %j", (slug, expected) => {
      expect(encodeSlug(slug)).toBe(expected)
    })

    it.each([
      ["photo.jpg", "attachment; filename=\"photo.jpg\""],
      ["say \"hi\"\\.txt", "attachment; filename=\"say \\\"hi\\\"\\\\.txt\""],
      ["Größe.pdf", "attachment; filename=\"Gr__e.pdf\"; filename*=UTF-8''Gr%C3%B6%C3%9Fe.pdf"],
      ["a'b (1).pdf\r\n", "attachment; filename=\"a'b (1).pdf__\"; filename*=UTF-8''a%27b%20%281%29.pdf%0D%0A"]
    ])("contentDispositionAttachment(%j)", (filename, expected) => {
      expect(contentDispositionAttachment(filename)).toBe(expected)
    })
  })

  describe("V2 Media Operations", () => {
    describe("getMediaV2", () => {
      it.effect("downloads binary content", () =>
        Effect.gen(function*() {
          const testData = new Uint8Array([1, 2, 3, 4, 5])

          const mockClient = createMockClient((request) =>
            Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(testData, {
                  status: 200,
                  headers: {
                    "Content-Type": "application/pdf",
                    "Content-Length": "5",
                    "ETag": "W/\"abc123\""
                  }
                })
              )
            )
          )

          const result = yield* getMediaV2(
            mockClient,
            v2Config,
            "Attachments('123')/$value"
          )

          expect(result.data).toEqual(testData)
          expect(result.contentType).toBe("application/pdf")
          expect(result.contentLength).toBe(5)
          expect(result.etag).toBe("W/\"abc123\"")
        }))

      it.effect("uses Accept header from options", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(new Uint8Array([]), { status: 200 })
              )
            )
          })

          yield* getMediaV2(mockClient, v2Config, "Test", {
            contentType: "image/jpeg",
            headers: undefined
          })

          expect(capturedRequest!.headers["accept"]).toBe("image/jpeg")
        }))
    })

    describe("getMediaStreamV2", () => {
      it.effect("returns stream result", () =>
        Effect.gen(function*() {
          const mockClient = createMockClient((request) =>
            Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(new Uint8Array([1, 2, 3]), {
                  status: 200,
                  headers: { "Content-Type": "application/pdf" }
                })
              )
            )
          )

          const result = yield* getMediaStreamV2(
            mockClient,
            v2Config,
            "Documents('1')/$value"
          )

          expect(result.contentType).toBe("application/pdf")
          expect(result.stream).toBeDefined()
        }))
    })

    describe("uploadMediaV2", () => {
      it.effect("uploads binary content", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(
                  JSON.stringify({ d: { id: "new-id" } }),
                  { status: 201, headers: { "Content-Type": "application/json" } }
                )
              )
            )
          })

          const data = new Uint8Array([1, 2, 3, 4, 5])
          const result = yield* uploadMediaV2(
            mockClient,
            v2Config,
            "Attachments",
            data,
            {
              contentType: "application/pdf",
              slug: "document.pdf",
              headers: undefined,
              contentId: undefined
            },
            Schema.Struct({ id: Schema.String })
          )

          expect(capturedRequest!.method).toBe("POST")
          expect(capturedRequest!.headers["content-type"]).toBe("application/pdf")
          expect(capturedRequest!.headers["slug"]).toBe("document.pdf")
          expect(result!.id).toBe("new-id")
        }))

      it.effect("returns void when no response schema", () =>
        Effect.gen(function*() {
          const mockClient = createMockClient((request) =>
            Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(null, { status: 204 })
              )
            )
          )

          const result = yield* uploadMediaV2<void, never, never>(
            mockClient,
            v2Config,
            "Attachments",
            new Uint8Array([1, 2, 3]),
            {
              contentType: "application/pdf",
              slug: undefined,
              headers: undefined,
              contentId: undefined
            }
          )

          expect(result).toBeUndefined()
        }))
    })

    describe("updateMediaV2", () => {
      it.effect("updates binary content with PUT", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(null, { status: 204 })
              )
            )
          })

          yield* updateMediaV2(
            mockClient,
            v2Config,
            "Attachments('123')/$value",
            new Uint8Array([1, 2, 3]),
            {
              contentType: "application/pdf",
              etag: "W/\"old\"",
              headers: undefined,
              slug: undefined,
              contentId: undefined
            }
          )

          expect(capturedRequest!.method).toBe("PUT")
          expect(capturedRequest!.headers["if-match"]).toBe("W/\"old\"")
        }))
    })

    describe("deleteMediaV2", () => {
      it.effect("deletes media content", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(null, { status: 204 })
              )
            )
          })

          yield* deleteMediaV2(
            mockClient,
            v2Config,
            "Attachments('123')/$value",
            "W/\"etag\""
          )

          expect(capturedRequest!.method).toBe("DELETE")
          expect(capturedRequest!.headers["if-match"]).toBe("W/\"etag\"")
        }))
    })
  })

  describe("V4 Media Operations", () => {
    describe("getMediaV4", () => {
      it.effect("downloads binary content with V4 headers", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null
          const testData = new Uint8Array([1, 2, 3])

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(testData, {
                  status: 200,
                  headers: { "Content-Type": "image/png" }
                })
              )
            )
          })

          const result = yield* getMediaV4(
            mockClient,
            v4Config,
            "Photos(1)/$value"
          )

          expect(capturedRequest!.headers["odata-version"]).toBe("4.0")
          expect(result.contentType).toBe("image/png")
        }))
    })

    describe("getMediaStreamV4", () => {
      it.effect("returns stream result with V4 headers", () =>
        Effect.gen(function*() {
          const mockClient = createMockClient((request) =>
            Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(new Uint8Array([1, 2, 3]), {
                  status: 200,
                  headers: { "Content-Type": "video/mp4" }
                })
              )
            )
          )

          const result = yield* getMediaStreamV4(
            mockClient,
            v4Config,
            "Videos(1)/$value"
          )

          expect(result.stream).toBeDefined()
        }))
    })

    describe("uploadMediaV4", () => {
      it.effect("uploads with Content-Disposition header", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(
                  JSON.stringify({ id: 1 }),
                  { status: 201, headers: { "Content-Type": "application/json" } }
                )
              )
            )
          })

          yield* uploadMediaV4(
            mockClient,
            v4Config,
            "Photos",
            new Uint8Array([1, 2, 3]),
            {
              contentType: "image/jpeg",
              slug: "photo.jpg",
              headers: undefined,
              contentId: undefined
            },
            Schema.Struct({ id: Schema.Number })
          )

          expect(capturedRequest!.headers["content-disposition"]).toBe("attachment; filename=\"photo.jpg\"")
          expect(capturedRequest!.headers["odata-version"]).toBe("4.0")
        }))
    })

    describe("updateMediaV4", () => {
      it.effect("updates with V4 headers", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(null, { status: 204 })
              )
            )
          })

          yield* updateMediaV4(
            mockClient,
            v4Config,
            "Photos(1)/$value",
            new Uint8Array([1, 2, 3]),
            {
              contentType: "image/jpeg",
              headers: undefined,
              slug: undefined,
              contentId: undefined
            }
          )

          expect(capturedRequest!.headers["odata-version"]).toBe("4.0")
        }))
    })

    describe("deleteMediaV4", () => {
      it.effect("deletes with V4 headers", () =>
        Effect.gen(function*() {
          let capturedRequest: HttpClientRequest.HttpClientRequest | null = null

          const mockClient = createMockClient((request) => {
            capturedRequest = request
            return Effect.succeed(
              HttpClientResponse.fromWeb(
                request,
                new Response(null, { status: 204 })
              )
            )
          })

          yield* deleteMediaV4(mockClient, v4Config, "Photos(1)/$value")

          expect(capturedRequest!.headers["odata-version"]).toBe("4.0")
        }))
    })
  })
  describe("request pipeline and errors", () => {
    type Fetch = (
      client: HttpClient.HttpClient,
      config: ODataClientConfigService,
      path: string
    ) => Effect.Effect<unknown, unknown>
    type Run = (client: HttpClient.HttpClient) => Effect.Effect<void, unknown>

    const capture = (response: () => Response) => {
      const captured: Array<{ request: HttpClientRequest.HttpClientRequest; url: string }> = []
      const client = HttpClient.make((request, url) => {
        captured.push({ request, url: url.toString() })
        return Effect.succeed(HttpClientResponse.fromWeb(request, response()))
      })
      return { captured, client }
    }

    it.effect("resolves paths against the service root and adds sap-client", () =>
      Effect.gen(function*() {
        const { captured, client } = capture(() => new Response(new Uint8Array([1])))

        yield* getMediaV2(client, { ...v2Config, sapClient: "100" }, "/Attachments('1')/$value")

        expect(captured[0].url).toBe(
          "https://test-server.com/sap/opu/odata/sap/TEST_SRV/Attachments('1')/$value?sap-client=100"
        )
      }))

    it.effect.each(
      [
        [
          "V2 update",
          "PUT",
          (client: HttpClient.HttpClient) =>
            updateMediaV2(client, { ...v2Config, useTunneling: true }, "A(1)/$value", new Uint8Array([1]), {
              contentType: "image/png",
              forceUpdate: true
            })
        ],
        [
          "V4 update",
          "PUT",
          (client: HttpClient.HttpClient) =>
            updateMediaV4(client, { ...v4Config, useTunneling: true }, "A(1)/$value", new Uint8Array([1]), {
              contentType: "image/png",
              etag: "W/\"1\""
            })
        ],
        [
          "V2 delete",
          "DELETE",
          (client: HttpClient.HttpClient) =>
            deleteMediaV2(client, { ...v2Config, useTunneling: true }, "A(1)/$value", "W/\"1\"")
        ],
        [
          "V4 delete",
          "DELETE",
          (client: HttpClient.HttpClient) => deleteMediaV4(client, { ...v4Config, useTunneling: true }, "A(1)/$value")
        ]
      ] satisfies ReadonlyArray<readonly [string, string, Run]>
    )("tunnels %s through POST when useTunneling is set", ([_, method, run]) =>
      Effect.gen(function*() {
        const { captured, client } = capture(() => new Response(null, { status: 204 }))

        yield* (run as Run)(client)

        expect(captured[0].request.method).toBe("POST")
        expect(captured[0].request.headers["x-http-method"]).toBe(method)
      }))

    it.effect("sends If-Match and the content type on update", () =>
      Effect.gen(function*() {
        const { captured, client } = capture(() => new Response(null, { status: 204 }))

        yield* updateMediaV4(client, v4Config, "A(1)/$value", new Uint8Array([1]), {
          contentType: "image/png",
          etag: "W/\"7\""
        })
        yield* updateMediaV2(client, v2Config, "A(1)/$value", new Uint8Array([1]), {
          contentType: "image/png",
          etag: "W/\"7\"",
          forceUpdate: true
        })

        expect(captured[0].request.method).toBe("PUT")
        expect(captured[0].request.headers["if-match"]).toBe("W/\"7\"")
        expect(captured[0].request.headers["content-type"]).toBe("image/png")
        expect(captured[1].request.headers["if-match"]).toBe("*")
      }))

    it.effect("encodes non-Latin-1 slugs and file names", () =>
      Effect.gen(function*() {
        const { captured, client } = capture(() => new Response(null, { status: 204 }))
        const options = { contentType: "application/pdf", slug: "Отчёт \"1\".pdf" }

        yield* uploadMediaV2(client, v2Config, "Files", new Uint8Array([1]), options)
        yield* uploadMediaV4(client, v4Config, "Files", new Uint8Array([1]), options)

        expect(captured[0].request.headers["slug"]).toBe(encodeSlug(options.slug))
        expect(captured[0].request.headers["slug"]).toMatch(/^[\x20-\x7e]+$/)
        expect(captured[1].request.headers["content-disposition"]).toBe(contentDispositionAttachment(options.slug))
        expect(captured[1].request.headers["content-disposition"]).toContain("filename*=UTF-8''%D0%9E")
      }))

    it.effect.each(
      [
        ["V2 download 404", getMediaV2, 404, "SapError"],
        ["V4 download 404", getMediaV4, 404, "ODataError"],
        ["V2 stream 404", getMediaStreamV2, 404, "SapError"],
        ["V4 stream 404", getMediaStreamV4, 404, "ODataError"]
      ] satisfies ReadonlyArray<readonly [string, Fetch, number, string]>
    )("%s keeps the status", ([_, fn, status, tag]) =>
      Effect.gen(function*() {
        const body = tag === "SapError"
          ? { error: { code: "NF", message: { lang: "en", value: "Not found" } } }
          : { error: { code: "NF", message: "Not found" } }
        const { client } = capture(() => Response.json(body, { status }))

        const error = yield* Effect.flip((fn as Fetch)(client, v2Config, "A(1)/$value"))

        expect(error).toMatchObject({ _tag: tag, status, code: "NF" })
      }))

    it.effect("keeps 412 status and response body on a failed update", () =>
      Effect.gen(function*() {
        const { client } = capture(() => new Response("precondition failed", { status: 412 }))

        const error = yield* Effect.flip(
          updateMediaV4(client, v4Config, "A(1)/$value", new Uint8Array([1]), { contentType: "image/png", etag: "x" })
        )

        expect(error).toMatchObject({ _tag: "ODataError", status: 412, responseBody: "precondition failed" })
      }))

    it.effect("fails with an unwrapped ParseError when the upload response does not match the schema", () =>
      Effect.gen(function*() {
        const { client } = capture(() => Response.json({ d: { id: 1 } }, { status: 201 }))

        const error = yield* Effect.flip(
          uploadMediaV2(
            client,
            v2Config,
            "Files",
            new Uint8Array([1]),
            { contentType: "image/png" },
            Schema.Struct({
              id: Schema.String
            })
          )
        )

        expect(error._tag).toBe("ParseError")
      }))
  })
})
