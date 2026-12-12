import { describe, expect, it } from "@effect/vitest"
import * as BigDecimal from "effect/BigDecimal"
import * as DateTime from "effect/DateTime"
import * as Duration from "effect/Duration"
import { InvalidLiteralError } from "../src/Errors.js"
import { buildEntityPath } from "../src/OData.js"
import { Int64 } from "../src/ODataSchema.js"
import { formatEntityKey, formatTypedUrlValue, type UrlValue } from "../src/ODataUrlFormat.js"
import { buildEntityPathV4 } from "../src/ODataV4.js"

const guid = "0b6a6c14-6e65-4e52-9e1b-2b3c4d5e6f70"
const utc = DateTime.makeUnsafe("2024-01-02T03:04:05Z")
const zoned = DateTime.setZone(utc, DateTime.zoneMakeOffset(2 * 60 * 60 * 1000))

describe("formatTypedUrlValue", () => {
  const cases: ReadonlyArray<readonly [string, UrlValue, string | undefined, string, string]> = [
    // [name, value, edmType, V2, V4]
    ["string", "O'Brien", undefined, "'O''Brien'", "'O''Brien'"],
    ["string typed", "x", "Edm.String", "'x'", "'x'"],
    ["guid", guid, "Edm.Guid", `guid'${guid}'`, guid],
    ["int32", 42, "Edm.Int32", "42", "42"],
    ["int64 number", 42, "Edm.Int64", "42L", "42"],
    ["int64 string", "9007199254740993", "Edm.Int64", "9007199254740993L", "9007199254740993"],
    [
      "int64 value",
      Int64.fromString("9007199254740993").pipe((o) => o._tag === "Some" ? o.value : Int64.fromNumber(0)),
      undefined,
      "9007199254740993L",
      "9007199254740993"
    ],
    ["decimal", BigDecimal.fromStringUnsafe("1.50"), "Edm.Decimal", "1.5M", "1.5"],
    ["decimal inferred", BigDecimal.fromStringUnsafe("1.5"), undefined, "1.5M", "1.5"],
    ["double", 1.5, "Edm.Double", "1.5d", "1.5"],
    ["NaN", NaN, "Edm.Double", "NaNd", "NaN"],
    ["INF", Infinity, undefined, "INF", "INF"],
    ["-INF", -Infinity, undefined, "-INF", "-INF"],
    ["DateTime from Utc", utc, "Edm.DateTime", "datetime'2024-01-02T03:04:05.000'", "2024-01-02T03:04:05.000Z"],
    [
      "DateTime from Date",
      new Date("2024-01-02T03:04:05Z"),
      "Edm.DateTime",
      "datetime'2024-01-02T03:04:05.000'",
      "2024-01-02T03:04:05.000Z"
    ],
    [
      "DateTimeOffset",
      zoned,
      "Edm.DateTimeOffset",
      "datetimeoffset'2024-01-02T05:04:05.000+02:00'",
      "2024-01-02T05:04:05.000+02:00"
    ],
    // Edm.Date and Edm.TimeOfDay only exist in V4; they format identically for both versions
    ["Date", utc, "Edm.Date", "2024-01-02", "2024-01-02"],
    ["Date string", "2024-01-02", "Edm.Date", "2024-01-02", "2024-01-02"],
    ["Time / Duration", Duration.seconds(90), "Edm.Time", "time'PT1M30S'", "duration'PT1M30S'"],
    ["Duration inferred", Duration.seconds(90), undefined, "time'PT1M30S'", "duration'PT1M30S'"],
    ["TimeOfDay", "12:30:00", "Edm.TimeOfDay", "12:30:00", "12:30:00"],
    ["enum member", "Red", "NS.Color", "'Red'", "NS.Color'Red'"],
    ["boolean", true, "Edm.Boolean", "true", "true"],
    ["null", null, "Edm.Guid", "null", "null"]
  ]

  for (const [name, value, edmType, v2, v4] of cases) {
    it(`formats ${name}`, () => {
      expect(formatTypedUrlValue(value, { version: "V2", edmType })).toBe(v2)
      expect(formatTypedUrlValue(value, { version: "V4", edmType })).toBe(v4)
    })
  }

  it("defaults to V4 formatting without options", () => {
    expect(formatTypedUrlValue(utc)).toBe("2024-01-02T03:04:05.000Z")
  })

  for (
    const [name, value, edmType] of [
      ["malformed guid", "not-a-guid", "Edm.Guid"],
      ["non-numeric int64", "12abc", "Edm.Int64"],
      ["fractional int32 string", "1.5", "Edm.Int32"],
      ["malformed date", "2024-1-2", "Edm.Date"],
      ["malformed time of day", "noon", "Edm.TimeOfDay"],
      ["duration from string", "PT1S", "Edm.Duration"],
      ["invalid Date", new Date("nope"), "Edm.DateTime"]
    ] as const
  ) {
    it(`throws InvalidLiteralError for ${name}`, () => {
      expect(() => formatTypedUrlValue(value, { version: "V4", edmType })).toThrow(InvalidLiteralError)
      expect(() => formatTypedUrlValue(value, { version: "V2", edmType })).toThrow(InvalidLiteralError)
    })
  }
})

describe("entity keys", () => {
  const cases: ReadonlyArray<
    readonly [string, Parameters<typeof formatEntityKey>[0], Record<string, string> | undefined, string, string]
  > = [
    ["string", "abc", undefined, "'abc'", "'abc'"],
    [
      "string with quote and reserved characters",
      "O'Brien/(x)#?",
      undefined,
      "'O''Brien%2F%28x%29%23%3F'",
      "'O''Brien%2F%28x%29%23%3F'"
    ],
    ["integer", 42, undefined, "42", "42"],
    ["single key record", { ID: "abc" }, undefined, "'abc'", "'abc'"],
    ["guid", guid, { ID: "Edm.Guid" }, `guid'${guid}'`, guid],
    ["guid record", { ID: guid }, { ID: "Edm.Guid" }, `guid'${guid}'`, guid],
    ["int64 number", 7, { ID: "Edm.Int64" }, "7L", "7"],
    ["decimal", BigDecimal.fromStringUnsafe("1.5"), { ID: "Edm.Decimal" }, "1.5M", "1.5"],
    [
      "datetime",
      utc,
      { At: "Edm.DateTime" },
      "datetime'2024-01-02T03:04:05.000'",
      "2024-01-02T03:04:05.000Z"
    ],
    [
      "datetimeoffset (+ is percent-encoded)",
      zoned,
      { At: "Edm.DateTimeOffset" },
      "datetimeoffset'2024-01-02T05:04:05.000%2B02:00'",
      "2024-01-02T05:04:05.000%2B02:00"
    ],
    [
      "composite",
      { OrderID: 1, Item: guid },
      { OrderID: "Edm.Int32", Item: "Edm.Guid" },
      `OrderID=1,Item=guid'${guid}'`,
      `OrderID=1,Item=${guid}`
    ]
  ]

  for (const [name, key, keyTypes, v2, v4] of cases) {
    it(`formats ${name}`, () => {
      expect(buildEntityPath("Set", key, { keyTypes })).toBe(`Set(${v2})`)
      expect(buildEntityPathV4("Set", key, { keyTypes })).toBe(`Set(${v4})`)
    })
  }

  it("rejects an empty key record", () => {
    expect(() => formatEntityKey({})).toThrow(InvalidLiteralError)
  })
})
