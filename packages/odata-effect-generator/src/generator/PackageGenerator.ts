/**
 * Self-contained ESM package configuration for generated clients.
 * @since 1.0.0
 */
import type { DataModel } from "../model/DataModel.js"

/**
 * Versions of the runtime packages that generated clients are written against.
 *
 * @since 1.4.0
 * @category generation
 */
export const RUNTIME_VERSIONS = {
  "@odata-effect/odata-effect": "^1.4.0",
  "@odata-effect/odata-effect-promise": "^4.0.13",
  effect: "^4.2.1"
} as const

/**
 * Package configuration for generated clients.
 *
 * @since 1.0.0
 * @category models
 */
export interface PackageConfig {
  readonly packageName: string
  readonly serviceName: string
}

/** Generate a standalone package manifest. @since 1.0.0 @category generation */
export const generatePackageJson = (dataModel: DataModel, config: PackageConfig): string =>
  JSON.stringify(
    {
      name: config.packageName,
      version: "0.0.0",
      type: "module",
      license: "MIT",
      description: `Effect-based OData client for ${dataModel.serviceName} service`,
      sideEffects: false,
      files: ["dist"],
      main: "./dist/index.js",
      types: "./dist/index.d.ts",
      exports: {
        ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
        "./*": { types: "./dist/*.d.ts", import: "./dist/*.js" }
      },
      publishConfig: { access: "public" },
      scripts: {
        build: "tsc -p tsconfig.build.json",
        check: "tsc -p tsconfig.json",
        test: "node --test",
        prepack: "npm run build"
      },
      // The runtime is shared with the application: a second copy of effect or
      // the OData runtime would break service tags and schema identity.
      peerDependencies: RUNTIME_VERSIONS,
      devDependencies: {
        ...RUNTIME_VERSIONS,
        typescript: "^7.0.2",
        "@types/node": "^22.8.5"
      }
    },
    null,
    2
  )

/** Generate the package check configuration. @since 1.0.0 @category generation */
export const generateTsconfig = (): string => JSON.stringify({ extends: "./tsconfig.src.json" }, null, 2)

/** Generate shared local compiler settings. @since 1.0.0 @category generation */
export const generateTsconfigSrc = (): string =>
  JSON.stringify(
    {
      include: ["src"],
      compilerOptions: {
        strict: true,
        exactOptionalPropertyTypes: true,
        skipLibCheck: true,
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        types: ["node"],
        rootDir: "src",
        noEmit: true
      }
    },
    null,
    2
  )

/** Generate a local test type-check configuration. @since 1.0.0 @category generation */
export const generateTsconfigTest = (): string =>
  JSON.stringify(
    {
      extends: "./tsconfig.src.json",
      include: ["src", "test"],
      compilerOptions: { rootDir: "." }
    },
    null,
    2
  )

/** Generate the distributable ESM build configuration. @since 1.0.0 @category generation */
export const generateTsconfigBuild = (): string =>
  JSON.stringify(
    {
      extends: "./tsconfig.src.json",
      compilerOptions: {
        noEmit: false,
        declaration: true,
        declarationMap: true,
        sourceMap: true,
        outDir: "dist"
      }
    },
    null,
    2
  )
