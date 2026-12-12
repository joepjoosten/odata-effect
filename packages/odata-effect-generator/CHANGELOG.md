# @odata-effect/odata-effect-generator

## 1.5.0

### Minor Changes

- [#91](https://github.com/joepjoosten/odata-effect/pull/91) [`5f73aca`](https://github.com/joepjoosten/odata-effect/commit/5f73aca1eb6249c8039f03b67949b5a572292c0d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix correctness issues found in a project-wide review and add missing client features.

  **Core (`@odata-effect/odata-effect`)**

  - `effect` is now a peer dependency (`^4.2.1`).
  - Literals and entity keys are formatted by EDM type (`formatTypedUrlValue`, `formatEntityKey` with `keyTypes`): V2 `guid'…'`, `datetime'…'`, `L`/`M` suffixes, V4 bare GUIDs, durations and enum literals. Invalid values fail with the new `InvalidLiteralError` instead of producing broken URLs.
  - V2 `/Date(ticks±offset)/` offsets are interpreted in minutes (previously HHMM). Numeric wire values are parsed strictly. New `ODataV4Number` schema.
  - All requests share one pipeline: relative URLs resolve against the service root, absolute `__next`/`@odata.nextLink` URLs pass through, `sap-client` is appended, `Accept`/`OData-Version` headers are set.
  - New config option `sapClient`. Tunneling applies consistently to all write operations; V2 `patch` uses `MERGE`.
  - New `getNextPage`, `streamCollection` and V2 `put`. V2 `$count` maps to `$inlinecount=allpages`. V4 `Prefer` header supports `odata.maxpagesize` and `odata.track-changes` (`includeCount` is deprecated).
  - SAP and V4 error payloads are parsed into `SapError` / `ODataError` (with `code` and `details`); typed errors are no longer re-wrapped. CRUD `getById` fails with `EntityNotFoundError` on 404. Projection options on CRUD fail with `InvalidQueryError`.
  - `QueryBuilder` is immutable; invalid V2 lambdas/nested expands fail with `InvalidQueryError`.
  - New `Sap` module: `withCsrfProtection` / `layerCsrfProtection` fetch, cache and refresh SAP Gateway CSRF tokens.
  - Batch: Content-ID on every part, responses matched by Content-ID or position, more robust multipart parsing, header injection rejected, empty batches rejected. Media: RFC 6266 `Content-Disposition`, encoded `Slug`, tunneling support.
  - Operation parameters are typed (`parameterTypes`) and encoded; new `executeV4ActionPrimitive`.

  **Promise (`@odata-effect/odata-effect-promise`)**

  - `effect` is now a peer dependency. `createODataRuntime` accepts the full client config (including `sapClient`) and an options argument with `csrfProtection`.

  **Generator (`@odata-effect/odata-effect-generator`)**

  - Generated services pass `keyTypes`/`parameterTypes` so keys and parameters are formatted correctly; V4 Int64/Decimal use `ODataV4Number`.
  - Supports overloaded, bound and HTTP-method-annotated operations, singletons, aliases, `TypeDefinition`, flags enums and EDMX 4.01.
  - Name collisions are resolved instead of producing invalid code; opt-in `naming.acronymAwareCamelCase`.
  - The CLI validates its config and prints the real version. Generated packages declare `effect` and `@odata-effect/odata-effect` (`^1.4.0`) as peer dependencies.

## 1.4.6

### Patch Changes

- [#89](https://github.com/joepjoosten/odata-effect/pull/89) [`427aa0a`](https://github.com/joepjoosten/odata-effect/commit/427aa0a0795a4538daf184b5b9c7e30c632b78b9) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.2.1.
  Generated packages use Effect 4.2.1 and require the matching core and promise releases.

## 1.4.5

### Patch Changes

- [#87](https://github.com/joepjoosten/odata-effect/pull/87) [`cca040a`](https://github.com/joepjoosten/odata-effect/commit/cca040ac1d7f367f2300a3bec4d4f10221e70201) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Attach the underlying `JSON.parse` error as `cause` when the CLI fails to parse a config file.

## 1.4.4

### Patch Changes

- [#85](https://github.com/joepjoosten/odata-effect/pull/85) [`b369cba`](https://github.com/joepjoosten/odata-effect/commit/b369cba82148eff21425a0ff7664bd1dc59309dd) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generated packages now use TypeScript 7 (`typescript@^7.0.2`) for their `check` and `build` scripts.
  The generated `tsconfig` files already avoid the options TypeScript 7 removed, so no other changes are needed.

## 1.4.3

### Patch Changes

- [#83](https://github.com/joepjoosten/odata-effect/pull/83) [`71f96c2`](https://github.com/joepjoosten/odata-effect/commit/71f96c239e3e8e9c62157b91c5906990236c7700) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.1.3.
  This pulls in `undici` 8.12.4 through `@effect/platform-node`, which resolves the open high-severity advisories in the generator's runtime dependencies.
  Generated packages use Effect 4.1.3 and require the matching core and promise releases.

## 1.4.2

### Patch Changes

- [#81](https://github.com/joepjoosten/odata-effect/pull/81) [`c902797`](https://github.com/joepjoosten/odata-effect/commit/c902797eed525a0e48e78c9d08e9ba963bfd32af) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to the stable 4.0.0 release.
  Effect 4.0.0 promotes the former `effect/unstable/*` modules, so imports now use `effect/http` and `effect/cli`.
  Generated packages use Effect 4.0.0 and require the matching core and promise releases.

## 1.4.1

### Patch Changes

- [#79](https://github.com/joepjoosten/odata-effect/pull/79) [`5b17d00`](https://github.com/joepjoosten/odata-effect/commit/5b17d00149a8da464385a763e8c9276b5a7d07ce) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.0.0-rc.112.
  Generated packages use RC112 and require the matching core and promise releases.

## 1.4.0

### Minor Changes

- [#76](https://github.com/joepjoosten/odata-effect/pull/76) [`fae7937`](https://github.com/joepjoosten/odata-effect/commit/fae7937c620347bac0f99da37100dd799bd6dd18) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate granular runtime model, operation, and entity-set service modules by default,
  with compatibility facades at existing import paths. Narrow imports follow resolved
  metadata dependencies, and lazy structural schema references safely support recursive
  models across ESM modules. Preserve naming overrides, editable semantics, and ESM
  extension configuration. Add native ESM decoding, generated typechecking, and Rollup
  integration coverage using synthetic metadata.

  Fix V2 wrapped navigation collections decoding renamed element fields twice.

## 1.3.0

### Minor Changes

- [#72](https://github.com/joepjoosten/odata-effect/pull/72) [`c8710e4`](https://github.com/joepjoosten/odata-effect/commit/c8710e40f2930dabbb36b60d9b6b1b46ddccf561) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate distinct CreateEntity and editable/update schemas. Include client-assigned keys on creation, honor inline Core.Computed/Core.Immutable and SAP creatable/updatable metadata, and allow CRUD factories to accept an optional createSchema while preserving the legacy default.

- [#66](https://github.com/joepjoosten/odata-effect/pull/66) [`b2e7251`](https://github.com/joepjoosten/odata-effect/commit/b2e725118d6c25f4c45bd12a9ec16e22b10029aa) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Emit removable schema, service and query-path initializers in files-only output. Add independently exported CRUD operations for operation-level tree shaking while preserving service objects.

- [#71](https://github.com/joepjoosten/odata-effect/pull/71) [`6fd021b`](https://github.com/joepjoosten/odata-effect/commit/6fd021bf8d304bf327c079fed2b1f4a8979926a4) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add getAllWithSchema/getByIdWithSchema and generated standalone WithSchema reads for typed projections. Implicit full-entity reads reject root/nested $select options before HTTP rather than decoding a projection as a full entity.

- [#73](https://github.com/joepjoosten/odata-effect/pull/73) [`e90ef7b`](https://github.com/joepjoosten/odata-effect/commit/e90ef7b01e09aabaade8f4179bf0a5190005c549) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate self-contained ESM packages with local TypeScript configs and Node test scripts, explicit build dependencies, compatible Effect versions and publishable exports. Default package-mode imports to .js extensions and remove repository-specific workspace paths.

### Patch Changes

- [#70](https://github.com/joepjoosten/odata-effect/pull/70) [`e3730b7`](https://github.com/joepjoosten/odata-effect/commit/e3730b7479d506e44b62f79bfb85f1ce32bd9378) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Share entity-key serialization across V2, V4 and generated byKey paths. Escape apostrophes and percent-encode URL delimiters in scalar and composite string keys.

- [#63](https://github.com/joepjoosten/odata-effect/pull/63) [`7f9b4be`](https://github.com/joepjoosten/odata-effect/commit/7f9b4beb4a3dd2e0f93fd416842eb808bdcc572f) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate enum schemas using Effect 4 Schema.Literals so every declared member is accepted.

- [#75](https://github.com/joepjoosten/odata-effect/pull/75) [`e704d61`](https://github.com/joepjoosten/odata-effect/commit/e704d61190453ff0dec7d90397b684a1de4554ac) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Infer the generated byKey entity type from its collection path, allowing keyed paths to compose with typed navigation and fetch operations without becoming Path<unknown>.

- [#65](https://github.com/joepjoosten/odata-effect/pull/65) [`a58e68a`](https://github.com/joepjoosten/odata-effect/commit/a58e68a9c7037f7da1d33d4c835b579e56dab36d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Resolve inherited fields, navigation properties and primary keys before generating models, services and query paths. Reject missing/cyclic bases and preserve renamed type references.

- [#67](https://github.com/joepjoosten/odata-effect/pull/67) [`4029df2`](https://github.com/joepjoosten/odata-effect/commit/4029df2174ae746104f6bef5ed4f35074cea0a75) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Carry protocol and EDM type metadata in generated query paths. Serialize V2 substringof, V4 dates/timestamps/durations, GUIDs and numeric literals correctly, preserve metadata through scalar transforms/lambdas, and reject unsupported lambda/nested-expand queries in V2.

- [#64](https://github.com/joepjoosten/odata-effect/pull/64) [`8007fbe`](https://github.com/joepjoosten/odata-effect/commit/8007fbe304d841c6269d57bc1501f579adeb15ac) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Use the unified ODataClientConfig service in generated V4 operations and their context types.

## 1.2.3

### Patch Changes

- [#46](https://github.com/joepjoosten/odata-effect/pull/46) [`cd4b275`](https://github.com/joepjoosten/odata-effect/commit/cd4b275018eac51d4ab3a6ba4621bcaaec3d4908) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update to the latest Effect 4 release candidate and migrate schema-backed errors to the RC API.

## 1.2.2

### Patch Changes

- [#44](https://github.com/joepjoosten/odata-effect/pull/44) [`ff38bdb`](https://github.com/joepjoosten/odata-effect/commit/ff38bdb3f18a45e386d55422f6f59d35950c0db5) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect, Effect Platform, and Effect Vitest dependencies to `4.0.0-beta.99`.

## 1.2.1

### Patch Changes

- [#35](https://github.com/joepjoosten/odata-effect/pull/35) [`44182f7`](https://github.com/joepjoosten/odata-effect/commit/44182f7536139313562e8cabf51b6edba369e35a) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Clarify that nested `QueryBuilder.expanding(...)` emits OData V4 inline expand options and that V2 services should use regular navigation `expand(...)`.

## 1.2.0

### Minor Changes

- [#30](https://github.com/joepjoosten/odata-effect/pull/30) [`52375e8`](https://github.com/joepjoosten/odata-effect/commit/52375e8909acf69d21699151a5f9a1113b495764) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate model schemas that expose expanded navigation payloads, add V2 deferred navigation handling, map generated query-model property names to OData path names, and allow generated path-builder fetch helpers to accept query options in pipe-friendly calls.

## 1.1.0

### Minor Changes

- [#28](https://github.com/joepjoosten/odata-effect/pull/28) [`55525ca`](https://github.com/joepjoosten/odata-effect/commit/55525ca3d9de6abcac3eada0b4e18db3cd9b79cf) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate pipeable query options for path builders with `withQueryOptions`, and allow terminal fetch helpers to consume paths carrying query options.

## 1.0.1

### Patch Changes

- [#25](https://github.com/joepjoosten/odata-effect/pull/25) [`ba43520`](https://github.com/joepjoosten/odata-effect/commit/ba435200c2948492db6e9b248087c320cc0cca06) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Finalize the Effect 4 migration release.

  This includes the `effect@4.0.0-beta.74` migration, removal of the temporary compatibility shims, generated client output updates for Effect 4 Schema APIs, partial update schema support for generated CRUD services, and expanded first-run README guidance for each package.

## 0.6.12

### Patch Changes

- [`a4ed423`](https://github.com/joepjoosten/odata-effect/commit/a4ed4230ce6b3a884310c597e3b42c17e3f547f8) Thanks [@joepjoosten](https://github.com/joepjoosten)! - - Fix: Generated Operations.ts now correctly imports only required modules:
  - `Schema` when return types use primitive schema types (not for parameters)
  - `ODataSchema` when return types use OData-specific schemas, or parameters use `ODataSchema.Int64`
  - `DateTime` when parameters/returns use `DateTime.Utc` or `DateTime.Zoned`
  - `Duration` when parameters/returns use `Duration.Duration`
  - `BigDecimal` when parameters/returns use `BigDecimal.BigDecimal`
  - Fix: DateTime types now correctly generate as `DateTime.Utc` and `DateTime.Zoned` instead of `DateTime.DateTime.Utc` and `DateTime.DateTime.Zoned`
  - Fix: Generated Models.ts now wraps ODataSchema types with `Schema.asSchema()` when used with `Schema.propertySignature` to satisfy TypeScript's `Schema.All` constraint
  - Change: `Edm.Int64` now generates as `ODataSchema.Int64` type (branded Int64) instead of `BigDecimal.BigDecimal`
  - Change: QueryPath mappings updated for Effect types:
    - `Edm.Int64` → `Int64Path`
    - `Edm.Decimal` → `BigDecimalPath`
    - `Edm.Time` (V2) → `DurationPath`
    - `Edm.Duration` (V4) → `DurationPath`

## 0.6.11

### Patch Changes

- [`135a237`](https://github.com/joepjoosten/odata-effect/commit/135a2375c1c5e3c3329d3fe0b7a05cba14d2649a) Thanks [@joepjoosten](https://github.com/joepjoosten)! - - Fix: Generated Operations.ts now correctly imports only required modules:
  - `Schema` when return types use primitive schema types (not for parameters)
  - `ODataSchema` when return types use OData-specific schemas (not for parameters)
  - `DateTime` when parameters/returns use `DateTime.DateTime.Utc` or `DateTime.DateTime.Zoned`
  - `Duration` when parameters/returns use `Duration.Duration`
  - `BigDecimal` when parameters/returns use `BigDecimal.BigDecimal`
  - Simplify generated fromKey mappings: use `Schema.String.pipe(Schema.fromKey("ID"))` instead of `Schema.propertySignature(Schema.String).pipe(Schema.fromKey("ID"))`
  - Simplify generated optional fields: use `Schema.NullishOr(Schema.String)` instead of `Schema.optionalWith(Schema.String, { nullable: true })`

## 0.6.10

### Patch Changes

- [`c349ceb`](https://github.com/joepjoosten/odata-effect/commit/c349ceb65ec3b1d72dad681cff432d88e9487d7f) Thanks [@joepjoosten](https://github.com/joepjoosten)! - - Fix: Generated Operations.ts now correctly imports Schema and ODataSchema when operations use DateTime, BigDecimal, or other special types
  - Simplify generated fromKey mappings: use `Schema.String.pipe(Schema.fromKey("ID"))` instead of `Schema.propertySignature(Schema.String).pipe(Schema.fromKey("ID"))`
  - Simplify generated optional fields: use `Schema.NullishOr(Schema.String)` instead of `Schema.optionalWith(Schema.String, { nullable: true })`

## 0.6.9

### Patch Changes

- [`e5d3757`](https://github.com/joepjoosten/odata-effect/commit/e5d3757a7f6be951132dad616d66935214f7b5cf) Thanks [@joepjoosten](https://github.com/joepjoosten)! - **@odata-effect/odata-effect-generator:**
  - Add explicit return type annotations to generated fetchCollection and fetchOne functions for TypeScript declaration portability
  - CLI: `--config` now accepts JSON string directly (e.g., `--config '{"esmExtensions": true}'`) or a file path
  - Change default for `esmExtensions` from `true` to `false`

## 0.6.8

### Patch Changes

- [`67dd37c`](https://github.com/joepjoosten/odata-effect/commit/67dd37ca183051ae23ae82e7fb1525ce7d71ff5e) Thanks [@joepjoosten](https://github.com/joepjoosten)! - **@odata-effect/odata-effect-generator:**

  - Add explicit return type annotations to generated fetchCollection and fetchOne functions for TypeScript declaration portability

  **@odata-effect/odata-effect:**

  - Add ODataClientError and ODataClientDependencies type aliases for declaration portability
  - Add ODataV4ClientError and ODataV4ClientDependencies type aliases for declaration portability
  - Add support for OData V3 single entity response format (entity at root with odata.metadata) in get, getComplex, expandDeferred, post, and executeFunctionImportEntity
  - Add ISO 8601 datetime format support to ODataV2DateTime and ODataV2DateTimeOffset schemas for V3 compatibility

## 0.6.7

### Patch Changes

- [`2fc9d9b`](https://github.com/joepjoosten/odata-effect/commit/2fc9d9b535f5c45d8546bcba266430b47c20f60d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - **@odata-effect/odata-effect-generator:**

  - Add explicit return type annotations to generated fetchCollection and fetchOne functions for TypeScript declaration portability

  **@odata-effect/odata-effect:**

  - Add ODataClientError and ODataClientDependencies type aliases for declaration portability
  - Add ODataV4ClientError and ODataV4ClientDependencies type aliases for declaration portability
  - Add support for OData V3 single entity response format (entity at root with odata.metadata) in get, getComplex, expandDeferred, post, and executeFunctionImportEntity

## 0.6.6

### Patch Changes

- [`b774df8`](https://github.com/joepjoosten/odata-effect/commit/b774df8e095ddf7d413a0f80a805eb604303476f) Thanks [@joepjoosten](https://github.com/joepjoosten)! - **@odata-effect/odata-effect-generator:**

  - Add explicit return type annotations to generated fetchCollection and fetchOne functions for TypeScript declaration portability

  **@odata-effect/odata-effect:**

  - Add ODataClientError and ODataClientDependencies type aliases for declaration portability
  - Add ODataV4ClientError and ODataV4ClientDependencies type aliases for declaration portability

## 0.6.5

### Patch Changes

- [`1b687d9`](https://github.com/joepjoosten/odata-effect/commit/1b687d9b7907156200e5c2fb6bdb5cdea048e9e2) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Convert branded types (BigDecimal, DateTime, Duration) to string in generated idToKey functions for EntityKey compatibility

## 0.6.4

### Patch Changes

- [`08ac524`](https://github.com/joepjoosten/odata-effect/commit/08ac52496751bfc763daedc91d3dd30f0c4cdc53) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix bugs from demo feedback:

  **@odata-effect/odata-effect:**

  - Add support for V2 legacy response format `{ d: [...] }` in addition to standard `{ d: { results: [...] } }`
  - Add support for OData V3/V4 response format `{ value: [...] }` with automatic runtime detection
  - Fix numeric key handling in V2 URLs (no longer quoted as strings)
  - Update EntityKey type to support string, number, and boolean key values
  - Add DateTime.DateTime and BigDecimal.BigDecimal type support in QueryBuilder FieldToPath mapping

  **@odata-effect/odata-effect-generator:**

  - Fix Schema.propertySignature usage for optional fields with fromKey (optionalWith already returns PropertySignature)
  - Remove unused DateTime/BigDecimal/Duration imports from generated Models.ts
  - Remove unused Effect import from generated PathBuilders.ts
  - Fix Edm.Decimal queryPath to use NumberPath for numeric comparisons in OData queries

## 0.6.3

### Patch Changes

- [`1f881c1`](https://github.com/joepjoosten/odata-effect/commit/1f881c1d74667ae78876bb178d09d460bf8ce538) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix bugs from demo feedback:

  **@odata-effect/odata-effect:**

  - Add support for V2 legacy response format `{ d: [...] }` in addition to standard `{ d: { results: [...] } }`
  - Fix numeric key handling in V2 URLs (no longer quoted as strings)
  - Update EntityKey type to support numeric keys in V2
  - Add DateTime.DateTime and BigDecimal.BigDecimal type support in QueryBuilder FieldToPath mapping

  **@odata-effect/odata-effect-generator:**

  - Fix Schema.propertySignature usage for optional fields with fromKey (optionalWith already returns PropertySignature)
  - Remove unused DateTime/BigDecimal/Duration imports from generated Models.ts
  - Remove unused Effect import from generated PathBuilders.ts
  - Fix Edm.Decimal queryPath to use NumberPath for numeric comparisons in OData queries

## 0.6.2

### Patch Changes

- [`3aff504`](https://github.com/joepjoosten/odata-effect/commit/3aff50455a919035113c810e439595addffc31fc) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix bugs from demo feedback:

  **@odata-effect/odata-effect:**

  - Add support for V2 legacy response format `{ d: [...] }` in addition to standard `{ d: { results: [...] } }`
  - Fix numeric key handling in V2 URLs (no longer quoted as strings)
  - Update EntityKey type to support numeric keys in V2
  - Add DateTime.DateTime and BigDecimal.BigDecimal type support in QueryBuilder FieldToPath mapping

  **@odata-effect/odata-effect-generator:**

  - Fix Schema.propertySignature usage for optional fields with fromKey (optionalWith already returns PropertySignature)
  - Remove unused DateTime/BigDecimal/Duration imports from generated Models.ts
  - Remove unused Effect import from generated PathBuilders.ts

## 0.6.1

### Patch Changes

- [`715de50`](https://github.com/joepjoosten/odata-effect/commit/715de505b7fc1fa9d95ff07e090a938e39acc59b) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix 6 bugs from demo feedback:

  **@odata-effect/odata-effect:**

  - Add support for V2 legacy response format `{ d: [...] }` in addition to standard `{ d: { results: [...] } }`
  - Fix numeric key handling in V2 URLs (no longer quoted as strings)
  - Add DateTime.DateTime type support in QueryBuilder FieldToPath mapping

  **@odata-effect/odata-effect-generator:**

  - Fix Schema.propertySignature usage for optional fields with fromKey (optionalWith already returns PropertySignature)
  - Remove unused DateTime/BigDecimal/Duration imports from generated Models.ts

## 0.6.0

### Minor Changes

- [`e795826`](https://github.com/joepjoosten/odata-effect/commit/e795826b6df97d4435771d8b590b5c76592a0ccb) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add configurable `.js` extensions for generated imports (ESM compatibility)

  Generated files now include `.js` extensions on relative imports by default, enabling compatibility with:

  - `moduleResolution: node16` / `nodenext`
  - Native Node.js ESM (no bundler)

  The `esmExtensions` option can be used to control this behavior:

  ```typescript
  import { generate } from "@odata-effect/odata-effect-generator";

  // Default: with .js extensions (ESM compatible)
  generate(dataModel, { outputDir: "./output" });
  // Generated: import { Product } from "./Models.js"

  // Opt-out for bundler setups
  generate(dataModel, { outputDir: "./output", esmExtensions: false });
  // Generated: import { Product } from "./Models"
  ```

## 0.5.0

### Minor Changes

- [`6262480`](https://github.com/joepjoosten/odata-effect/commit/626248078c571ca28eb5168fe6d647ab0f523e3f) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add OData-specific Effect Schema types for proper V2/V4 wire format handling

  OData V2 and V4 use different wire formats that require special encoding/decoding. This adds schemas that properly handle these formats using Effect's built-in types:

  **Effect Types Used:**

  - `DateTime.Utc` / `DateTime.Zoned` for date/time values
  - `BigDecimal.BigDecimal` for Int64 and Decimal (preserves precision)
  - `Duration.Duration` for time durations

  **OData V2 Formats:**

  - `Edm.DateTime`: `/Date(milliseconds)/` → `DateTime.Utc`
  - `Edm.DateTimeOffset`: `/Date(milliseconds+offset)/` → `DateTime.Zoned`
  - `Edm.Time`: ISO 8601 duration (`PT12H30M15S`) → `Duration.Duration`
  - `Edm.Int64`, `Edm.Decimal`: Strings → `BigDecimal.BigDecimal`
  - `Edm.Byte`, `Edm.SByte`, `Edm.Single`, `Edm.Double`: Strings → `number`

  **OData V4 Formats:**

  - `Edm.DateTimeOffset`: ISO 8601 (`2022-12-31T23:59:59Z`) → `DateTime.Zoned`
  - `Edm.Date`: Date-only (`2022-12-31`) → `DateTime.Utc`
  - `Edm.Duration`: ISO 8601 duration → `Duration.Duration`

  **New ODataSchema Module:**

  ```typescript
  import { ODataSchema } from "@odata-effect/odata-effect";
  import * as Schema from "effect/Schema";

  // V2 DateTime: "/Date(1672531199000)/" -> DateTime.Utc
  const dateField = ODataSchema.ODataV2DateTime;

  // V4 Date: "2022-12-31" -> DateTime.Utc
  const dateOnlyField = ODataSchema.ODataV4Date;

  // V2 Int64: "9007199254740993" -> BigDecimal.BigDecimal
  const int64Field = ODataSchema.ODataV2Int64;

  // V2 Time: "PT12H30M15S" -> Duration.Duration
  const timeField = ODataSchema.ODataV2Time;
  ```

  **Generator Updates:**

  The generator now uses these OData-specific schemas and automatically adds required Effect type imports (DateTime, BigDecimal, Duration) to generated Models when needed.

## 0.4.1

### Patch Changes

- [`ce2be6a`](https://github.com/joepjoosten/odata-effect/commit/ce2be6a77afe32ac915949e4a622386fe7caca3d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix lint formatting issues (import ordering and quote styles)

## 0.4.0

### Minor Changes

- [`ac88ead`](https://github.com/joepjoosten/odata-effect/commit/ac88ead496fabea4143b4a3b4402f98e06abeb26) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add property name mapping with Schema.fromKey for OData V2 compatibility

  OData V2 responses use PascalCase property names (e.g., `ID`, `ReleaseDate`), but the generator converts them to camelCase for TypeScript (e.g., `id`, `releaseDate`). This caused schema validation failures because the decoded property names didn't match the JSON.

  **Schema.fromKey Mapping:**

  Generated schemas now use `Schema.propertySignature` with `Schema.fromKey` to map between encoded (PascalCase) and decoded (camelCase) property names:

  ```typescript
  // Before (caused validation errors with OData V2 responses)
  export class Product extends Schema.Class<Product>("Product")({
    id: Schema.Number,
    productName: Schema.String,
  })

  // After (correctly maps OData property names)
  export class Product extends Schema.Class<Product>("Product")({
    id: Schema.propertySignature(Schema.Number).pipe(Schema.fromKey("ID")),
    productName: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("ProductName")),
  })
  ```

  **Custom Name Overrides:**

  Added support for custom property and type name overrides via a JSON config file:

  ```bash
  odata-effect-gen generate metadata.xml ./output --config odata-effect.config.json
  ```

  Config file format:

  ```json
  {
    "overrides": {
      "properties": {
        "ID": "id",
        "SKU": "sku"
      },
      "entities": {
        "Product": {
          "name": "Product",
          "properties": {
            "ProductID": "productId"
          }
        }
      },
      "complexTypes": {
        "Address": {
          "properties": {
            "ZIPCode": "zipCode"
          }
        }
      },
      "operations": {
        "GetProductsByRating": {
          "name": "fetchProductsByRating",
          "parameters": {
            "rating": "minRating"
          }
        }
      }
    }
  }
  ```

  This allows:

  - Global property name overrides (e.g., `ID` → `id` instead of `iD`)
  - Entity-specific property overrides
  - Complex type-specific property overrides
  - Type name overrides
  - Operation name overrides (function imports, functions, actions)
  - Operation parameter name overrides

  **QueryModels Integration:**

  The NamingOverrides also flow through to QueryModels generation. Query interfaces use TypeScript names while path constructors use OData names:

  ```typescript
  // Generated QueryModels.ts
  export interface QProduct {
    readonly id: NumberPath; // TypeScript name from override
    readonly productName: StringPath; // TypeScript name from override
  }

  export const qProduct: QProduct = {
    id: new NumberPath("ID"), // OData name for queries
    productName: new StringPath("ProductName"), // OData name for queries
  };
  ```

  This ensures type-safe query building with proper OData protocol compatibility.

  **Operations Integration:**

  Operations (function imports, functions, actions) also support naming overrides and proper name mapping:

  ```typescript
  // Generated Operations.ts
  export interface GetProductsByRatingParams {
    readonly minRating: number  // TypeScript name from override
  }

  export const fetchProductsByRating = (
    params: GetProductsByRatingParams
  ): Effect.Effect<...> =>
    Effect.gen(function*() {
      const parameters: ODataOps.OperationParameters = {
        "rating": params.minRating,  // Maps to OData parameter name
      }
      // ...
    })
  ```

  This ensures TypeScript code uses friendly names while OData API calls use the correct protocol names.

## 0.3.2

### Patch Changes

- [`85cff95`](https://github.com/joepjoosten/odata-effect/commit/85cff95e675e22972b6cdb0c7c91053d2e727282) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix OperationsGenerator using incorrect module paths

  The OperationsGenerator was importing from the old module paths (`ODataClient` and `ODataV4Client`) which were renamed to `OData` and `ODataV4`. This caused TypeScript to fail type inference, resulting in generated operations returning `Effect<T, unknown, unknown>` instead of the proper error and context types.

## 0.3.1

### Patch Changes

- c65f777: Add `toPromise` helper for composable Effect-to-Promise conversion

  **@odata-effect/odata-effect-promise:**

  - Add `toPromise(runtime)` function that can be used at the end of any pipe chain
  - Export directly from the main entry point for convenience
  - Works with any Effect-based OData operation

  **@odata-effect/odata-effect-generator:**

  - PathBuilders now import and re-export `toPromise` from `@odata-effect/odata-effect-promise`
  - Reduces generated code duplication

  Usage:

  ```typescript
  import { pipe } from "effect";
  import { OData } from "@odata-effect/odata-effect";
  import {
    createODataRuntime,
    toPromise,
  } from "@odata-effect/odata-effect-promise";

  const runtime = createODataRuntime({ baseUrl: "...", servicePath: "..." });

  // Use with any Effect
  const product = await pipe(
    OData.get("Products('1')", ProductSchema),
    toPromise(runtime)
  );

  // Use with generated services
  const products = await pipe(ProductService.getAll(), toPromise(runtime));
  ```

## 0.3.0

### Minor Changes

- Add CRUD factory for type-safe entity operations

  **@odata-effect/odata-effect:**

  - Add `Crud` module with `crud()` factory for OData V2 entity services
  - Add `CrudV4` module with `crud()` factory for OData V4 entity services
  - Provides `getAll`, `getById`, `create`, `update`, `delete` operations
  - Can be used standalone or with generated code

  **@odata-effect/odata-effect-generator:**

  - Simplify generated `Services.ts` to use the crud factory instead of generating duplicate CRUD code
  - Reduces generated code size significantly

## 0.2.1

### Patch Changes

- Fix composite key ID type generation to use only Struct schema instead of Union with String

  Previously, composite keys were generated as `Schema.Union(Schema.String, Schema.Struct({ ... }))` which made no sense - a single string cannot represent multiple key values. Now composite keys correctly generate as just `Schema.Struct({ key1: ..., key2: ... })`.

## 0.2.0

### Minor Changes

- [`8dc61e5`](https://github.com/joepjoosten/odata-effect/commit/8dc61e5ceb2d5823794043f062a630f99dd3e155) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add `--files-only` option to generate only source files without project configuration files (package.json, tsconfig, etc.). When enabled, files are output directly to the output directory instead of a src/ subdirectory.

  Also fixed:

  - Removed unnecessary re-exports from @odata-effect/odata-effect in generated index.ts
  - Removed `.js` extensions from local imports in generated files
  - Fixed QueryModels.ts to use subpath import for QueryBuilder

- [`87176f4`](https://github.com/joepjoosten/odata-effect/commit/87176f437c3165c101d126e2d6cfa047cb022bdc) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add Operations.ts generation for unbound OData operations.

  **New Features:**

  - Generates `Operations.ts` for FunctionImports (V2) and unbound Functions/Actions (V4)
  - Automatic parameter handling for functions with required/optional parameters
  - Support for both POST (Actions) and GET (Functions) HTTP methods
  - Only generated when the service defines unbound operations

  **Usage:**

  ```typescript
  import { Operations } from "./generated";

  // V4 Function (GET, no side effects)
  const airport =
    yield * Operations.getNearestAirport({ lat: 51.5, lon: -0.1 });

  // V4 Action (POST, may have side effects)
  yield * Operations.resetDataSource();

  // V2 FunctionImport
  const products = yield * Operations.getProductsByRating({ rating: 5 });
  ```

- [`87176f4`](https://github.com/joepjoosten/odata-effect/commit/87176f437c3165c101d126e2d6cfa047cb022bdc) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add tree-shakable PathBuilders for type-safe OData navigation using pipe().

  **New Features:**

  - `PathBuilders.ts` - Generates branded path types and navigation functions
  - Fully tree-shakable: each navigation function is a separate export
  - Type-safe navigation enforced at compile time via branded `Path<TEntity, IsCollection>` type
  - Support for entity inheritance with type casting functions (`asFlight`, `asEvent`, etc.)
  - Terminal operations: `fetchCollection(Schema)` and `fetchOne(Schema)`
  - Model suffix for type imports (`Person as PersonModel`) to avoid naming collisions

  **Usage:**

  ```typescript
  import { pipe } from "effect";
  import {
    People,
    byKey,
    trips,
    planItems,
    asFlight,
    fetchCollection,
  } from "./generated";
  import { Flight } from "./generated";

  const flights =
    yield *
    pipe(
      People, // Path<PersonModel, true>
      byKey("russellwhyte"), // Path<PersonModel, false>
      trips, // Path<TripModel, true>
      byKey(0), // Path<TripModel, false>
      planItems, // Path<PlanItemModel, true>
      asFlight, // Path<FlightModel, true>
      fetchCollection(Flight)
    );
  ```

  **Breaking Change:** Replaces the previous object-based `*Navigation.ts` files with the new pipe-based `PathBuilders.ts` approach.

## 0.1.2

### Patch Changes

- [`c810201`](https://github.com/joepjoosten/odata-effect/commit/c810201ba565419cb48a152386cb378304a5f4cb) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix generated service imports to use subpath imports instead of main package exports. The generated code now correctly imports from `@odata-effect/odata-effect/ODataClient`, `@odata-effect/odata-effect/ODataV4Client`, `@odata-effect/odata-effect/OData`, `@odata-effect/odata-effect/ODataV4`, and `@odata-effect/odata-effect/Errors` for proper tree-shaking support.

  Also fixed CLI documentation to show correct usage: `odata-effect-gen generate <metadata-path> <output-dir>`

## 0.1.1

### Patch Changes

- [`e019e3e`](https://github.com/joepjoosten/odata-effect/commit/e019e3e488667b5e868c91b04cd25fc26187762d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix bin path for CLI executable. The `odata-effect-gen` command was not working due to incorrect path in package.json.

## 0.1.0

### Minor Changes

- [`181dc6a`](https://github.com/joepjoosten/odata-effect/commit/181dc6af616ab274e8380dbbf10486eddb5eb3a9) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Initial release of odata-effect packages, including core OData client, Promise-based wrapper, and code generator for type-safe service clients.
