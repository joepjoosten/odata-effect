# @odata-effect/odata-effect

## 1.4.0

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

## 1.3.4

### Patch Changes

- [#89](https://github.com/joepjoosten/odata-effect/pull/89) [`427aa0a`](https://github.com/joepjoosten/odata-effect/commit/427aa0a0795a4538daf184b5b9c7e30c632b78b9) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.2.1.
  Generated packages use Effect 4.2.1 and require the matching core and promise releases.

## 1.3.3

### Patch Changes

- [#83](https://github.com/joepjoosten/odata-effect/pull/83) [`71f96c2`](https://github.com/joepjoosten/odata-effect/commit/71f96c239e3e8e9c62157b91c5906990236c7700) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.1.3.
  This pulls in `undici` 8.12.4 through `@effect/platform-node`, which resolves the open high-severity advisories in the generator's runtime dependencies.
  Generated packages use Effect 4.1.3 and require the matching core and promise releases.

## 1.3.2

### Patch Changes

- [#81](https://github.com/joepjoosten/odata-effect/pull/81) [`c902797`](https://github.com/joepjoosten/odata-effect/commit/c902797eed525a0e48e78c9d08e9ba963bfd32af) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to the stable 4.0.0 release.
  Effect 4.0.0 promotes the former `effect/unstable/*` modules, so imports now use `effect/http` and `effect/cli`.
  Generated packages use Effect 4.0.0 and require the matching core and promise releases.

## 1.3.1

### Patch Changes

- [#79](https://github.com/joepjoosten/odata-effect/pull/79) [`5b17d00`](https://github.com/joepjoosten/odata-effect/commit/5b17d00149a8da464385a763e8c9276b5a7d07ce) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.0.0-rc.112.
  Generated packages use RC112 and require the matching core and promise releases.

## 1.3.0

### Minor Changes

- [#72](https://github.com/joepjoosten/odata-effect/pull/72) [`c8710e4`](https://github.com/joepjoosten/odata-effect/commit/c8710e40f2930dabbb36b60d9b6b1b46ddccf561) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate distinct CreateEntity and editable/update schemas. Include client-assigned keys on creation, honor inline Core.Computed/Core.Immutable and SAP creatable/updatable metadata, and allow CRUD factories to accept an optional createSchema while preserving the legacy default.

- [#71](https://github.com/joepjoosten/odata-effect/pull/71) [`6fd021b`](https://github.com/joepjoosten/odata-effect/commit/6fd021bf8d304bf327c079fed2b1f4a8979926a4) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add getAllWithSchema/getByIdWithSchema and generated standalone WithSchema reads for typed projections. Implicit full-entity reads reject root/nested $select options before HTTP rather than decoding a projection as a full entity.

- [#67](https://github.com/joepjoosten/odata-effect/pull/67) [`4029df2`](https://github.com/joepjoosten/odata-effect/commit/4029df2174ae746104f6bef5ed4f35074cea0a75) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Carry protocol and EDM type metadata in generated query paths. Serialize V2 substringof, V4 dates/timestamps/durations, GUIDs and numeric literals correctly, preserve metadata through scalar transforms/lambdas, and reject unsupported lambda/nested-expand queries in V2.

### Patch Changes

- [#70](https://github.com/joepjoosten/odata-effect/pull/70) [`e3730b7`](https://github.com/joepjoosten/odata-effect/commit/e3730b7479d506e44b62f79bfb85f1ce32bd9378) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Share entity-key serialization across V2, V4 and generated byKey paths. Escape apostrophes and percent-encode URL delimiters in scalar and composite string keys.

- [#61](https://github.com/joepjoosten/odata-effect/pull/61) [`bf51a29`](https://github.com/joepjoosten/odata-effect/commit/bf51a292347efd184ccae97fb1ec5fc6c9df4b95) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Accept explicitly undefined optional encoded fields in partial CRUD schemas, as generated by Effect Schema.optional with exactOptionalPropertyTypes enabled.

- [#68](https://github.com/joepjoosten/odata-effect/pull/68) [`35b7999`](https://github.com/joepjoosten/odata-effect/commit/35b7999e06db9da28e96fb43d5d496c6af391174) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Parenthesize combined fluent filters to preserve OR/AND precedence for chained, array and callback inputs.

- [#69](https://github.com/joepjoosten/odata-effect/pull/69) [`65c49f9`](https://github.com/joepjoosten/odata-effect/commit/65c49f94ddb9d3b48475c2e051da5a048d48c53d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Preserve nested entity and collection navigation in any/all queries and use distinct aliases for nested scopes without mutating reusable query paths.

## 1.2.5

### Patch Changes

- [#46](https://github.com/joepjoosten/odata-effect/pull/46) [`cd4b275`](https://github.com/joepjoosten/odata-effect/commit/cd4b275018eac51d4ab3a6ba4621bcaaec3d4908) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update to the latest Effect 4 release candidate and migrate schema-backed errors to the RC API.

## 1.2.4

### Patch Changes

- [#44](https://github.com/joepjoosten/odata-effect/pull/44) [`ff38bdb`](https://github.com/joepjoosten/odata-effect/commit/ff38bdb3f18a45e386d55422f6f59d35950c0db5) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect, Effect Platform, and Effect Vitest dependencies to `4.0.0-beta.99`.

## 1.2.3

### Patch Changes

- [#42](https://github.com/joepjoosten/odata-effect/pull/42) [`2b812c7`](https://github.com/joepjoosten/odata-effect/commit/2b812c78d7c0e7386c63f01aec5ed81d4e30f28e) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix OData V2 function import URL generation to separate multiple query parameters with `&` instead of a comma.

## 1.2.2

### Patch Changes

- [#37](https://github.com/joepjoosten/odata-effect/pull/37) [`bf6a2a1`](https://github.com/joepjoosten/odata-effect/commit/bf6a2a1d18433c6f695b88e358de3f017d1dcf71) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Include failed HTTP response status codes and response bodies on `ODataError` instances so request failures are easier to debug across V2, V4, and operation helpers.

- [#40](https://github.com/joepjoosten/odata-effect/pull/40) [`d18d9d3`](https://github.com/joepjoosten/odata-effect/commit/d18d9d3667004b335f71b6cfb266fe61638c4ee1) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix lint issues in the OData error diagnostics implementation so the package is ready for release.

## 1.2.1

### Patch Changes

- [#35](https://github.com/joepjoosten/odata-effect/pull/35) [`44182f7`](https://github.com/joepjoosten/odata-effect/commit/44182f7536139313562e8cabf51b6edba369e35a) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Clarify that nested `QueryBuilder.expanding(...)` emits OData V4 inline expand options and that V2 services should use regular navigation `expand(...)`.

## 1.2.0

### Minor Changes

- [#33](https://github.com/joepjoosten/odata-effect/pull/33) [`9082ae0`](https://github.com/joepjoosten/odata-effect/commit/9082ae09cb859f1cedb27721dd205675d97468fc) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add typed nested navigation expansion through `QueryBuilder.expanding`, allowing generated query models to configure select, filter, expand, ordering, and paging options for expanded navigation targets.

## 1.1.0

### Minor Changes

- [#30](https://github.com/joepjoosten/odata-effect/pull/30) [`52375e8`](https://github.com/joepjoosten/odata-effect/commit/52375e8909acf69d21699151a5f9a1113b495764) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Generate model schemas that expose expanded navigation payloads, add V2 deferred navigation handling, map generated query-model property names to OData path names, and allow generated path-builder fetch helpers to accept query options in pipe-friendly calls.

## 1.0.1

### Patch Changes

- [#25](https://github.com/joepjoosten/odata-effect/pull/25) [`ba43520`](https://github.com/joepjoosten/odata-effect/commit/ba435200c2948492db6e9b248087c320cc0cca06) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Finalize the Effect 4 migration release.

  This includes the `effect@4.0.0-beta.74` migration, removal of the temporary compatibility shims, generated client output updates for Effect 4 Schema APIs, partial update schema support for generated CRUD services, and expanded first-run README guidance for each package.

## 0.7.0

### Minor Changes

- [`a4ed423`](https://github.com/joepjoosten/odata-effect/commit/a4ed4230ce6b3a884310c597e3b42c17e3f547f8) Thanks [@joepjoosten](https://github.com/joepjoosten)! - - Add new `ODataUrlFormat` module with shared V2/V4 URL value formatting:
  - `formatV2UrlValue()` - Format values for V2 URLs (filters, function parameters)
  - `formatV4UrlValue()` - Format values for V4 URLs
  - `escapeString()` - Escape single quotes in strings
  - `encodeUrlValue()` - URL encode for query parameters
  - Add branded `Int64` type that wraps BigDecimal for proper V2 URL serialization:
    - `Int64.make()`, `Int64.fromNumber()`, `Int64.fromString()`, `Int64.fromBigInt()`
    - `Int64.isInt64()` type guard for runtime detection
    - `Int64.format()` for string conversion
  - Add support for Effect types in `OperationParameters`:
    - `DateTime.Utc` and `DateTime.Zoned` for date/time parameters
    - `Duration.Duration` for time/duration parameters
    - `Int64` for Int64 parameters (V2: serialized with 'L' suffix)
    - `BigDecimal.BigDecimal` for Decimal parameters (V2: serialized with 'M' suffix)
  - Extend `QueryBuilder` to support Effect types:
    - `DateTimePath` now accepts `DateTime.Utc`, `DateTime.Zoned` in addition to `Date`
    - New `DurationPath` for `Duration.Duration` fields
    - New `Int64Path` for `Int64` fields
    - New `BigDecimalPath` for `BigDecimal.BigDecimal` fields
  - Fix V2 URL serialization to match OData spec:
    - `datetime'2022-12-31T23:59:59'` (no Z suffix)
    - `datetimeoffset'2022-12-31T23:59:59Z'` for zoned datetime
    - `time'PT12H30M15S'` for duration
    - `123L` suffix for Int64
    - `12.22M` suffix for Decimal
  - Fix V4 URL serialization:
    - Duration uses literal format without prefix
  - Update `ODataV2Int64` schema to decode to `Int64` instead of `BigDecimal`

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

## 0.6.4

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

## 0.6.3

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

## 0.6.2

### Patch Changes

- [`715de50`](https://github.com/joepjoosten/odata-effect/commit/715de505b7fc1fa9d95ff07e090a938e39acc59b) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix 6 bugs from demo feedback:

  **@odata-effect/odata-effect:**

  - Add support for V2 legacy response format `{ d: [...] }` in addition to standard `{ d: { results: [...] } }`
  - Fix numeric key handling in V2 URLs (no longer quoted as strings)
  - Add DateTime.DateTime type support in QueryBuilder FieldToPath mapping

  **@odata-effect/odata-effect-generator:**

  - Fix Schema.propertySignature usage for optional fields with fromKey (optionalWith already returns PropertySignature)
  - Remove unused DateTime/BigDecimal/Duration imports from generated Models.ts

## 0.6.1

### Patch Changes

- [`a4bf44c`](https://github.com/joepjoosten/odata-effect/commit/a4bf44ca095d61ba40c093c152e17486b29eee51) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update ODataSchema documentation to reflect Effect types usage

## 0.6.0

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

## 0.5.1

### Patch Changes

- [`ce2be6a`](https://github.com/joepjoosten/odata-effect/commit/ce2be6a77afe32ac915949e4a622386fe7caca3d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix lint formatting issues (import ordering and quote styles)

## 0.5.0

### Minor Changes

- [`9fcf492`](https://github.com/joepjoosten/odata-effect/commit/9fcf4924c8e8d3acece1b85916888250a37138bd) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Add HTTP method tunneling support via X-HTTP-Method header

  Added `useTunneling` option to `ODataClientConfigService`. When enabled, PUT, PATCH, and DELETE requests are tunneled via POST using the `X-HTTP-Method` header. This is useful when firewalls or proxies block these HTTP methods.

  ```typescript
  const config = {
    baseUrl: "https://server.com",
    servicePath: "/odata/",
    useTunneling: true,
  };
  ```

  When `useTunneling: true`:

  - **V2**: DELETE uses POST with `X-HTTP-Method: DELETE` (PATCH already uses POST with `X-Http-Method: MERGE`)
  - **V4**: PATCH uses POST with `X-HTTP-Method: PATCH`, PUT uses POST with `X-HTTP-Method: PUT`, DELETE uses POST with `X-HTTP-Method: DELETE`

- [`9fcf492`](https://github.com/joepjoosten/odata-effect/commit/9fcf4924c8e8d3acece1b85916888250a37138bd) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Unified ODataClientConfig, platform-independent HTTP client, and request tunneling support

  ### @odata-effect/odata-effect

  - Added `Config` module with unified `ODataClientConfig` context tag
  - V2 and V4 now share the same configuration (`ODataClientConfig`)
  - Removed `ODataV4ClientConfig` and `ODataV4ClientConfigService` (use `ODataClientConfig` and `ODataClientConfigService` instead)
  - Added `useTunneling` option to tunnel PUT, PATCH, and DELETE requests via POST using the X-HTTP-Method header

  **Request Tunneling:**

  When `useTunneling: true` is set in the config, PUT, PATCH, and DELETE requests are sent as POST requests with the `X-HTTP-Method` header. This is useful when firewalls or proxies block these HTTP methods.

  ```typescript
  const config = {
    baseUrl: "https://server.com",
    servicePath: "/odata/",
    useTunneling: true, // PUT/PATCH/DELETE will use POST with X-HTTP-Method header
  };
  ```

  ### @odata-effect/odata-effect-promise

  **Breaking Changes:**

  - `createODataRuntime` now requires an `httpClientLayer` parameter for platform independence
  - Removed `createODataV4Runtime` (use `createODataRuntime` for both V2 and V4)
  - Removed `ODataV4Runtime` type (use `ODataRuntime` for both V2 and V4)
  - Removed `@effect/platform-node` from dependencies (users must provide their own HTTP client layer)

  **Migration:**

  Before:

  ```typescript
  import { createODataRuntime } from "@odata-effect/odata-effect-promise";

  const runtime = createODataRuntime({
    baseUrl: "https://server.com",
    servicePath: "/odata/",
  });
  ```

  After:

  ```typescript
  import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
  import { createODataRuntime } from "@odata-effect/odata-effect-promise";

  const runtime = createODataRuntime(
    { baseUrl: "https://server.com", servicePath: "/odata/" },
    NodeHttpClient.layer
  );
  ```

## 0.4.0

### Minor Changes

- [`5f2449e`](https://github.com/joepjoosten/odata-effect/commit/5f2449e8da46cfae51f6f5a463ee8275c76c79ab) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Unified ODataClientConfig for V2 and V4, platform-independent HTTP client

  ### @odata-effect/odata-effect

  - Added `Config` module with unified `ODataClientConfig` context tag
  - V2 and V4 now share the same configuration (`ODataClientConfig`)
  - Removed `ODataV4ClientConfig` and `ODataV4ClientConfigService` (use `ODataClientConfig` and `ODataClientConfigService` instead)

  ### @odata-effect/odata-effect-promise

  **Breaking Changes:**

  - `createODataRuntime` now requires an `httpClientLayer` parameter for platform independence
  - Removed `createODataV4Runtime` (use `createODataRuntime` for both V2 and V4)
  - Removed `ODataV4Runtime` type (use `ODataRuntime` for both V2 and V4)
  - Removed `@effect/platform-node` from dependencies (users must provide their own HTTP client layer)

  **Migration:**

  Before:

  ```typescript
  import { createODataRuntime } from "@odata-effect/odata-effect-promise";

  const runtime = createODataRuntime({
    baseUrl: "https://server.com",
    servicePath: "/odata/",
  });
  ```

  After:

  ```typescript
  import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
  import { createODataRuntime } from "@odata-effect/odata-effect-promise";

  const runtime = createODataRuntime(
    { baseUrl: "https://server.com", servicePath: "/odata/" },
    NodeHttpClient.layer
  );
  ```

  For Bun:

  ```typescript
  import * as BunHttpClient from "@effect/platform-bun/BunHttpClient";
  import { createODataRuntime } from "@odata-effect/odata-effect-promise";

  const runtime = createODataRuntime(
    { baseUrl: "https://server.com", servicePath: "/odata/" },
    BunHttpClient.layer
  );
  ```

## 0.3.1

### Patch Changes

- [`7f74d96`](https://github.com/joepjoosten/odata-effect/commit/7f74d9637c447983450178a6f6219149e3adaee8) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Support optional parameters in OData operations

  Added `undefined` to the `OperationParameters` type and filter out undefined values when building function import URLs. This allows callers to pass optional parameters that are excluded from the generated URL when not provided.

## 0.3.0

### Minor Changes

- Merge ODataClient/ODataV4Client modules into OData/ODataV4

  **BREAKING CHANGE:** The `ODataClient` and `ODataV4Client` modules have been removed. All their exports are now available in `OData` and `ODataV4` respectively.

  Before:

  ```ts
  import { OData, ODataClient } from "@odata-effect/odata-effect";
  const config = ODataClient.ODataClientConfig;
  ```

  After:

  ```ts
  import { OData } from "@odata-effect/odata-effect";
  const config = OData.ODataClientConfig;
  ```

  This simplifies the API - each version (V2/V4) now has a single module containing everything: config, schemas, types, and operations.

## 0.2.0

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

## 0.1.0

### Minor Changes

- [`181dc6a`](https://github.com/joepjoosten/odata-effect/commit/181dc6af616ab274e8380dbbf10486eddb5eb3a9) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Initial release of odata-effect packages, including core OData client, Promise-based wrapper, and code generator for type-safe service clients.
