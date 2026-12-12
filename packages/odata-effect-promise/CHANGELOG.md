# @odata-effect/odata-effect-promise

## 4.1.0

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

### Patch Changes

- Updated dependencies [[`5f73aca`](https://github.com/joepjoosten/odata-effect/commit/5f73aca1eb6249c8039f03b67949b5a572292c0d)]:
  - @odata-effect/odata-effect@1.4.0

## 4.0.13

### Patch Changes

- [#89](https://github.com/joepjoosten/odata-effect/pull/89) [`427aa0a`](https://github.com/joepjoosten/odata-effect/commit/427aa0a0795a4538daf184b5b9c7e30c632b78b9) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.2.1.
  Generated packages use Effect 4.2.1 and require the matching core and promise releases.
- Updated dependencies [[`427aa0a`](https://github.com/joepjoosten/odata-effect/commit/427aa0a0795a4538daf184b5b9c7e30c632b78b9)]:
  - @odata-effect/odata-effect@1.3.4

## 4.0.12

### Patch Changes

- [#83](https://github.com/joepjoosten/odata-effect/pull/83) [`71f96c2`](https://github.com/joepjoosten/odata-effect/commit/71f96c239e3e8e9c62157b91c5906990236c7700) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.1.3.
  This pulls in `undici` 8.12.4 through `@effect/platform-node`, which resolves the open high-severity advisories in the generator's runtime dependencies.
  Generated packages use Effect 4.1.3 and require the matching core and promise releases.
- Updated dependencies [[`71f96c2`](https://github.com/joepjoosten/odata-effect/commit/71f96c239e3e8e9c62157b91c5906990236c7700)]:
  - @odata-effect/odata-effect@1.3.3

## 4.0.11

### Patch Changes

- [#81](https://github.com/joepjoosten/odata-effect/pull/81) [`c902797`](https://github.com/joepjoosten/odata-effect/commit/c902797eed525a0e48e78c9d08e9ba963bfd32af) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to the stable 4.0.0 release.
  Effect 4.0.0 promotes the former `effect/unstable/*` modules, so imports now use `effect/http` and `effect/cli`.
  Generated packages use Effect 4.0.0 and require the matching core and promise releases.
- Updated dependencies [[`c902797`](https://github.com/joepjoosten/odata-effect/commit/c902797eed525a0e48e78c9d08e9ba963bfd32af)]:
  - @odata-effect/odata-effect@1.3.2

## 4.0.10

### Patch Changes

- [#79](https://github.com/joepjoosten/odata-effect/pull/79) [`5b17d00`](https://github.com/joepjoosten/odata-effect/commit/5b17d00149a8da464385a763e8c9276b5a7d07ce) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect and the associated platform and test packages to 4.0.0-rc.112.
  Generated packages use RC112 and require the matching core and promise releases.
- Updated dependencies [[`5b17d00`](https://github.com/joepjoosten/odata-effect/commit/5b17d00149a8da464385a763e8c9276b5a7d07ce)]:
  - @odata-effect/odata-effect@1.3.1

## 4.0.9

### Patch Changes

- [#74](https://github.com/joepjoosten/odata-effect/pull/74) [`c9e363c`](https://github.com/joepjoosten/odata-effect/commit/c9e363ca56880c1acb952b9174a89f4476e683db) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Constrain toPromise to the services provided by ODataRuntime. Effects requiring application services must provide them before conversion, so missing dependencies now produce a compile-time error instead of a runtime defect.

- Updated dependencies [[`c8710e4`](https://github.com/joepjoosten/odata-effect/commit/c8710e40f2930dabbb36b60d9b6b1b46ddccf561), [`e3730b7`](https://github.com/joepjoosten/odata-effect/commit/e3730b7479d506e44b62f79bfb85f1ce32bd9378), [`bf51a29`](https://github.com/joepjoosten/odata-effect/commit/bf51a292347efd184ccae97fb1ec5fc6c9df4b95), [`35b7999`](https://github.com/joepjoosten/odata-effect/commit/35b7999e06db9da28e96fb43d5d496c6af391174), [`65c49f9`](https://github.com/joepjoosten/odata-effect/commit/65c49f94ddb9d3b48475c2e051da5a048d48c53d), [`6fd021b`](https://github.com/joepjoosten/odata-effect/commit/6fd021bf8d304bf327c079fed2b1f4a8979926a4), [`4029df2`](https://github.com/joepjoosten/odata-effect/commit/4029df2174ae746104f6bef5ed4f35074cea0a75)]:
  - @odata-effect/odata-effect@1.3.0

## 4.0.8

### Patch Changes

- [#46](https://github.com/joepjoosten/odata-effect/pull/46) [`cd4b275`](https://github.com/joepjoosten/odata-effect/commit/cd4b275018eac51d4ab3a6ba4621bcaaec3d4908) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update to the latest Effect 4 release candidate and migrate schema-backed errors to the RC API.

- Updated dependencies [[`cd4b275`](https://github.com/joepjoosten/odata-effect/commit/cd4b275018eac51d4ab3a6ba4621bcaaec3d4908)]:
  - @odata-effect/odata-effect@1.2.5

## 4.0.7

### Patch Changes

- [#44](https://github.com/joepjoosten/odata-effect/pull/44) [`ff38bdb`](https://github.com/joepjoosten/odata-effect/commit/ff38bdb3f18a45e386d55422f6f59d35950c0db5) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Update Effect, Effect Platform, and Effect Vitest dependencies to `4.0.0-beta.99`.

- Updated dependencies [[`ff38bdb`](https://github.com/joepjoosten/odata-effect/commit/ff38bdb3f18a45e386d55422f6f59d35950c0db5)]:
  - @odata-effect/odata-effect@1.2.4

## 4.0.6

### Patch Changes

- Updated dependencies [[`2b812c7`](https://github.com/joepjoosten/odata-effect/commit/2b812c78d7c0e7386c63f01aec5ed81d4e30f28e)]:
  - @odata-effect/odata-effect@1.2.3

## 4.0.5

### Patch Changes

- Updated dependencies [[`bf6a2a1`](https://github.com/joepjoosten/odata-effect/commit/bf6a2a1d18433c6f695b88e358de3f017d1dcf71), [`d18d9d3`](https://github.com/joepjoosten/odata-effect/commit/d18d9d3667004b335f71b6cfb266fe61638c4ee1)]:
  - @odata-effect/odata-effect@1.2.2

## 4.0.4

### Patch Changes

- Updated dependencies [[`44182f7`](https://github.com/joepjoosten/odata-effect/commit/44182f7536139313562e8cabf51b6edba369e35a)]:
  - @odata-effect/odata-effect@1.2.1

## 4.0.3

### Patch Changes

- Updated dependencies [[`9082ae0`](https://github.com/joepjoosten/odata-effect/commit/9082ae09cb859f1cedb27721dd205675d97468fc)]:
  - @odata-effect/odata-effect@1.2.0

## 4.0.2

### Patch Changes

- Updated dependencies [[`52375e8`](https://github.com/joepjoosten/odata-effect/commit/52375e8909acf69d21699151a5f9a1113b495764)]:
  - @odata-effect/odata-effect@1.1.0

## 4.0.1

### Patch Changes

- [#25](https://github.com/joepjoosten/odata-effect/pull/25) [`ba43520`](https://github.com/joepjoosten/odata-effect/commit/ba435200c2948492db6e9b248087c320cc0cca06) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Finalize the Effect 4 migration release.

  This includes the `effect@4.0.0-beta.74` migration, removal of the temporary compatibility shims, generated client output updates for Effect 4 Schema APIs, partial update schema support for generated CRUD services, and expanded first-run README guidance for each package.

- Updated dependencies [[`ba43520`](https://github.com/joepjoosten/odata-effect/commit/ba435200c2948492db6e9b248087c320cc0cca06)]:
  - @odata-effect/odata-effect@1.0.1

## 3.0.11

### Patch Changes

- Updated dependencies [[`a4ed423`](https://github.com/joepjoosten/odata-effect/commit/a4ed4230ce6b3a884310c597e3b42c17e3f547f8)]:
  - @odata-effect/odata-effect@0.7.0

## 3.0.10

### Patch Changes

- Updated dependencies [[`67dd37c`](https://github.com/joepjoosten/odata-effect/commit/67dd37ca183051ae23ae82e7fb1525ce7d71ff5e)]:
  - @odata-effect/odata-effect@0.6.8

## 3.0.9

### Patch Changes

- Updated dependencies [[`2fc9d9b`](https://github.com/joepjoosten/odata-effect/commit/2fc9d9b535f5c45d8546bcba266430b47c20f60d)]:
  - @odata-effect/odata-effect@0.6.7

## 3.0.8

### Patch Changes

- Updated dependencies [[`b774df8`](https://github.com/joepjoosten/odata-effect/commit/b774df8e095ddf7d413a0f80a805eb604303476f)]:
  - @odata-effect/odata-effect@0.6.6

## 3.0.7

### Patch Changes

- Updated dependencies [[`08ac524`](https://github.com/joepjoosten/odata-effect/commit/08ac52496751bfc763daedc91d3dd30f0c4cdc53)]:
  - @odata-effect/odata-effect@0.6.5

## 3.0.6

### Patch Changes

- Updated dependencies [[`1f881c1`](https://github.com/joepjoosten/odata-effect/commit/1f881c1d74667ae78876bb178d09d460bf8ce538)]:
  - @odata-effect/odata-effect@0.6.4

## 3.0.5

### Patch Changes

- Updated dependencies [[`3aff504`](https://github.com/joepjoosten/odata-effect/commit/3aff50455a919035113c810e439595addffc31fc)]:
  - @odata-effect/odata-effect@0.6.3

## 3.0.4

### Patch Changes

- Updated dependencies [[`715de50`](https://github.com/joepjoosten/odata-effect/commit/715de505b7fc1fa9d95ff07e090a938e39acc59b)]:
  - @odata-effect/odata-effect@0.6.2

## 3.0.3

### Patch Changes

- Updated dependencies [[`a4bf44c`](https://github.com/joepjoosten/odata-effect/commit/a4bf44ca095d61ba40c093c152e17486b29eee51)]:
  - @odata-effect/odata-effect@0.6.1

## 3.0.2

### Patch Changes

- Updated dependencies [[`6262480`](https://github.com/joepjoosten/odata-effect/commit/626248078c571ca28eb5168fe6d647ab0f523e3f)]:
  - @odata-effect/odata-effect@0.6.0

## 3.0.1

### Patch Changes

- [`ce2be6a`](https://github.com/joepjoosten/odata-effect/commit/ce2be6a77afe32ac915949e4a622386fe7caca3d) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Fix lint formatting issues (import ordering and quote styles)

- Updated dependencies [[`ce2be6a`](https://github.com/joepjoosten/odata-effect/commit/ce2be6a77afe32ac915949e4a622386fe7caca3d)]:
  - @odata-effect/odata-effect@0.5.1

## 3.0.0

### Major Changes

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

### Patch Changes

- Updated dependencies [[`9fcf492`](https://github.com/joepjoosten/odata-effect/commit/9fcf4924c8e8d3acece1b85916888250a37138bd), [`9fcf492`](https://github.com/joepjoosten/odata-effect/commit/9fcf4924c8e8d3acece1b85916888250a37138bd)]:
  - @odata-effect/odata-effect@0.5.0

## 2.0.0

### Major Changes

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

### Patch Changes

- Updated dependencies [[`5f2449e`](https://github.com/joepjoosten/odata-effect/commit/5f2449e8da46cfae51f6f5a463ee8275c76c79ab)]:
  - @odata-effect/odata-effect@0.4.0

## 1.0.1

### Patch Changes

- Updated dependencies [[`7f74d96`](https://github.com/joepjoosten/odata-effect/commit/7f74d9637c447983450178a6f6219149e3adaee8)]:
  - @odata-effect/odata-effect@0.3.1

## 1.0.0

### Major Changes

- Remove OData and ODataV4 wrapper modules in favor of toPromise

  **BREAKING CHANGE:** The `OData` and `ODataV4` namespace exports have been removed from this package.

  Before:

  ```typescript
  import * as OData from "@odata-effect/odata-effect-promise/OData";
  const product = await OData.get(runtime, "Products('1')", ProductSchema);
  ```

  After:

  ```typescript
  import { pipe } from "effect";
  import { OData } from "@odata-effect/odata-effect";
  import { toPromise } from "@odata-effect/odata-effect-promise";

  const product = await pipe(
    OData.get("Products('1')", ProductSchema),
    toPromise(runtime)
  );
  ```

  The new pattern is more composable and works with any Effect-based operation:

  - OData/ODataV4 functions from `@odata-effect/odata-effect`
  - Generated CRUD services
  - Generated PathBuilders

## 0.2.0

### Minor Changes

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

## 0.1.2

### Patch Changes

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

- Updated dependencies []:
  - @odata-effect/odata-effect@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - @odata-effect/odata-effect@0.2.0

## 0.1.0

### Minor Changes

- [`181dc6a`](https://github.com/joepjoosten/odata-effect/commit/181dc6af616ab274e8380dbbf10486eddb5eb3a9) Thanks [@joepjoosten](https://github.com/joepjoosten)! - Initial release of odata-effect packages, including core OData client, Promise-based wrapper, and code generator for type-safe service clients.

### Patch Changes

- Updated dependencies [[`181dc6a`](https://github.com/joepjoosten/odata-effect/commit/181dc6af616ab274e8380dbbf10486eddb5eb3a9)]:
  - @odata-effect/odata-effect@0.1.0
