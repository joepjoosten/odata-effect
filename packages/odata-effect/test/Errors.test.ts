import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import {
  catchODataError,
  catchODataV4Error,
  errorFromResponseBody,
  InvalidLiteralError,
  ODataError,
  ParseError,
  SapError
} from "../src/Errors.js"

/** A full SAP Gateway error payload, as returned by ABAP OData V2 services. */
const sapPayload = {
  error: {
    code: "SY/530",
    message: { lang: "en", value: "Material 4711 is locked by user SMITH" },
    innererror: {
      application: {
        component_id: "MM-IM",
        service_namespace: "/SAP/",
        service_id: "API_MATERIAL_SRV",
        service_version: "0001"
      },
      transactionid: "4F7A1C2B",
      timestamp: "20240102030405.1234567",
      Error_Resolution: { SAP_Transaction: "Run transaction /IWFND/ERROR_LOG", SAP_Note: "See SAP Note 1797736" },
      errordetails: [
        { code: "M3/897", message: "Material 4711 is locked", propertyref: "", severity: "error", target: "" }
      ]
    }
  }
}

describe("errorFromResponseBody", () => {
  it("turns a full SAP payload into SapError with details", () => {
    const body = JSON.stringify(sapPayload)
    const error = errorFromResponseBody("Request failed", { status: 423, responseBody: body })
    expect(error).toBeInstanceOf(SapError)
    expect(error).toMatchObject({
      code: "SY/530",
      message: "Material 4711 is locked by user SMITH",
      status: 423,
      responseBody: body,
      details: [{ code: "M3/897", severity: "error" }]
    })
  })

  it("accepts SAP payloads without innererror or lang", () => {
    const error = errorFromResponseBody("Request failed", {
      status: 400,
      responseBody: JSON.stringify({ error: { code: "X", message: { value: "Bad" } } })
    })
    expect(error).toMatchObject({ _tag: "SapError", code: "X", message: "Bad" })
  })

  it("reads OData V4 payloads into ODataError code and details", () => {
    const error = errorFromResponseBody("Request failed", {
      status: 400,
      responseBody: JSON.stringify({
        error: { code: "E1", message: "Invalid", details: [{ code: "E2", message: "Name too long", target: "Name" }] }
      })
    })
    expect(error).toBeInstanceOf(ODataError)
    expect(error).toMatchObject({
      message: "Request failed: Invalid",
      code: "E1",
      details: [{ code: "E2", message: "Name too long", target: "Name" }]
    })
  })

  it("keeps plain-text and empty bodies", () => {
    expect(errorFromResponseBody("Failed", { status: 500, responseBody: "Boom" }))
      .toMatchObject({ _tag: "ODataError", message: "Failed: Boom", responseBody: "Boom", status: 500 })
    const empty = errorFromResponseBody("Failed", { status: 502, responseBody: "  " })
    expect(empty).toMatchObject({ _tag: "ODataError", message: "Failed", status: 502 })
    expect(empty.responseBody).toBeUndefined()
  })

  it("does not produce SapError when SAP parsing is disabled", () => {
    const error = errorFromResponseBody("Failed", { responseBody: JSON.stringify(sapPayload), sapErrors: false })
    expect(error._tag).toBe("ODataError")
  })
})

describe("catchODataError", () => {
  for (
    const error of [
      new ParseError({ message: "bad body" }),
      new SapError({ code: "X", message: "y" }),
      new InvalidLiteralError({ message: "bad guid" })
    ]
  ) {
    it.effect(`passes ${error._tag} through unchanged`, () =>
      Effect.gen(function*() {
        expect(yield* Effect.fail(error).pipe(catchODataError("Failed"), Effect.flip)).toBe(error)
        expect(yield* Effect.fail(error).pipe(catchODataV4Error("Failed"), Effect.flip)).toBe(error)
      }))
  }

  it.effect("wraps unknown failures in ODataError with the cause", () =>
    Effect.gen(function*() {
      const cause = new Error("socket hang up")
      const error = yield* Effect.fail(cause).pipe(catchODataError("Failed"), Effect.flip)
      expect(error).toMatchObject({ _tag: "ODataError", message: "Failed", cause })
    }))
})
