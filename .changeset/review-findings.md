---
"@odata-effect/odata-effect": minor
"@odata-effect/odata-effect-promise": minor
"@odata-effect/odata-effect-generator": minor
---

Fix correctness issues found in a project-wide review and add missing client features.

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
