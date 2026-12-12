import { NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { execFileSync, spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as path from "node:path"
import { vi } from "vitest"
import { parseConfig } from "../src/Cli.js"

const packageDir = path.resolve(__dirname, "..")
const tsx = path.resolve(packageDir, "../../node_modules/.bin/tsx")
const bin = path.join(packageDir, "src/bin.ts")

const failureMessage = (configValue: string) =>
  Effect.gen(function*() {
    const exit = yield* Effect.exit(parseConfig(configValue))
    expect(Exit.isFailure(exit)).toBe(true)
    return Exit.isFailure(exit) ? String(exit.cause) : ""
  }).pipe(Effect.provide(NodeServices.layer))

describe("Cli", () => {
  it.effect("parses a valid inline config", () =>
    Effect.gen(function*() {
      const config = yield* parseConfig(
        JSON.stringify({ overrides: { properties: { ID: "id" } }, naming: { acronymAwareCamelCase: true } })
      )
      expect(config.overrides?.properties).toEqual({ ID: "id" })
      expect(config.naming?.acronymAwareCamelCase).toBe(true)
    }).pipe(Effect.provide(NodeServices.layer)))

  it.effect("rejects invalid JSON, unknown keys and wrong types with user-facing errors", () =>
    Effect.gen(function*() {
      expect(yield* failureMessage("{ not json")).toContain("Invalid JSON in --config")
      expect(yield* failureMessage(JSON.stringify({ overides: {} }))).toContain("Invalid config in --config")
      expect(yield* failureMessage(JSON.stringify({ esmExtensions: "yes" }))).toContain("Invalid config")
      expect(yield* failureMessage("/does/not/exist.json")).toContain("Failed to read config file")
    }))

  it("importing the package index has no side effects and does not expose the bin", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never)
    try {
      const index = await import("../src/index.js")
      expect(Object.keys(index)).not.toContain("bin")
      expect(exit).not.toHaveBeenCalled()
    } finally {
      exit.mockRestore()
    }
    expect(fs.readFileSync(path.join(packageDir, "src/index.ts"), "utf-8")).not.toContain("bin.js")
  })

  it("reports the package version and exits non-zero on invalid config", { timeout: 30_000 }, () => {
    const version = JSON.parse(fs.readFileSync(path.join(packageDir, "package.json"), "utf-8")).version
    expect(execFileSync(tsx, [bin, "--version"], { encoding: "utf-8" })).toContain(version)
    const result = spawnSync(tsx, [bin, "generate", "metadata.xml", "out", "--config", "{\"bogus\":1}"], {
      encoding: "utf-8"
    })
    expect(result.status).not.toBe(0)
    expect(result.stderr + result.stdout).toContain("Invalid config in --config")
  })
})
