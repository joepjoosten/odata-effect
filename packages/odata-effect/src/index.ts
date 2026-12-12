/**
 * OData Batch Request Support.
 *
 * Supports OData `$batch` operations for executing multiple requests in a single HTTP call.
 * - V2: multipart/mixed format
 * - V4: multipart/mixed or JSON format
 *
 * **Request URLs.** The `url` of a batch request is relative to the service root.
 * A leading `/` is stripped (`"/Products"` and `"Products"` are the same request);
 * absolute URLs (`https://…`) are passed through unchanged.
 *
 * **Request ids.** Every request carries an id that is sent as its `Content-ID`
 * (multipart) or `id` (JSON). Requests without an id get a sequential one
 * (`"1"`, `"2"`, …, skipping ids already in use); changesets without an id get
 * `"changeset_1"`, `"changeset_2"`, …. Ids must be unique within a batch.
 * Responses are matched back to the request ids: by `Content-ID` when the
 * server echoes it, otherwise by position.
 *
 * **Response count.** A batch response must contain one response per request.
 * Fewer responses are accepted only when one of the returned responses failed
 * (the service stops processing after the first failure unless
 * `continueOnError` is set); any other mismatch fails with a `ParseError`.
 *
 * @since 1.0.0
 */
export * as Batch from "./Batch.js"

/**
 * OData client configuration.
 *
 * This module provides the unified configuration context tag used by both
 * OData V2 and V4 operations. Since V2 and V4 share the same configuration
 * structure (baseUrl and servicePath), a single config works for both.
 *
 * @example
 * ```ts
 * import { ODataClientConfig } from "@odata-effect/odata-effect/Config"
 * import * as Layer from "effect/Layer"
 *
 * const configLayer = Layer.succeed(ODataClientConfig, {
 *   baseUrl: "https://server.com",
 *   servicePath: "/sap/opu/odata/sap/MY_SERVICE/"
 * })
 * ```
 *
 * @since 1.0.0
 */
export * as Config from "./Config.js"

/**
 * CRUD factory for OData V2 entity services.
 *
 * This module provides a factory function to create type-safe CRUD operations
 * for OData V2 entity sets. Instead of generating duplicate code for each entity,
 * use this factory with your entity schemas.
 *
 * @example
 * ```ts
 * import { crud } from "@odata-effect/odata-effect/Crud"
 * import { Product, EditableProduct } from "./Models"
 *
 * export const ProductService = crud({
 *   path: "Products",
 *   schema: Product,
 *   editableSchema: EditableProduct,
 *   // Key property name → EDM type, for keys that are not plain strings/integers
 *   keyTypes: { ID: "Edm.Int32" },
 *   idToKey: (id: number) => ({ ID: id })
 * })
 *
 * // Usage:
 * const products = yield* ProductService.getAll()
 * const product = yield* ProductService.getById(123)
 * const created = yield* ProductService.create({ name: "Widget", price: 9.99 })
 * yield* ProductService.update(123, { price: 12.99 }, { etag: product.__metadata?.etag })
 * yield* ProductService.delete(123)
 * ```
 *
 * @since 1.0.0
 */
export * as Crud from "./Crud.js"

/**
 * CRUD factory for OData V4 entity services.
 *
 * @example
 * ```ts
 * import { crud } from "@odata-effect/odata-effect/CrudV4"
 * import { Person, EditablePerson } from "./Models"
 *
 * export const PersonService = crud({
 *   path: "People",
 *   schema: Person,
 *   editableSchema: EditablePerson,
 *   idToKey: (userName: string) => ({ UserName: userName })
 * })
 *
 * // Usage:
 * const people = yield* PersonService.getAll()
 * const person = yield* PersonService.getById("russellwhyte")
 * yield* PersonService.update("russellwhyte", { FirstName: "Russell" })
 * yield* PersonService.delete("russellwhyte")
 * ```
 *
 * @since 1.0.0
 */
export * as CrudV4 from "./CrudV4.js"

/**
 * Error types for OData services.
 *
 * Every operation in this package fails with one of:
 *
 * - `ParseError` — the response body could not be decoded with the given schema.
 * - `SapError` — the service answered with an SAP Gateway (OData V2) error payload.
 * - `ODataError` — any other failure (transport errors, non-2xx responses, OData V4
 *   error payloads, request encoding failures). `status`, `code` and `responseBody`
 *   are filled in whenever the server sent a response.
 * - `InvalidLiteralError` — a value could not be serialized as an OData literal
 *   (for example a malformed GUID). Pure helpers throw it; operations fail with it.
 *
 * @since 1.0.0
 */
export * as Errors from "./Errors.js"

/**
 * OData Media Entity Support.
 *
 * Provides functionality for working with OData media entities (binary content).
 * Supports both V2 and V4 media handling.
 *
 * Paths are relative to the service root (a leading `/` is stripped); absolute
 * URLs are requested as-is. Requests go through the shared OData client
 * pipeline: `sap-client` is added when configured, and PUT/DELETE are tunneled
 * through POST (`X-HTTP-Method`) when `useTunneling` is set.
 *
 * Errors: failed requests produce `ODataError` (V2: `SapError` for SAP Gateway
 * error payloads) carrying the HTTP `status` and `responseBody`; undecodable
 * response bodies produce `ParseError`.
 *
 * @since 1.0.0
 */
export * as Media from "./Media.js"

/**
 * OData V2 client module.
 *
 * This module provides everything needed for OData V2 operations:
 * - Configuration context tag
 * - Response schemas for parsing OData responses
 * - Query options types
 * - Tree-shakable operation functions (get, post, patch, del)
 * - Utility functions for path building
 *
 * @example
 * ```ts
 * // Namespace import - nice autocomplete, tree-shakable
 * import { OData } from "@odata-effect/odata-effect"
 * const entity = yield* OData.get("Products('123')", ProductSchema)
 * const items = yield* OData.getCollection("Products", ProductSchema)
 *
 * // Direct import - maximum tree-shaking
 * import { get, ODataClientConfig } from "@odata-effect/odata-effect/OData"
 * const entity = yield* get("Products('123')", ProductSchema)
 * ```
 *
 * @since 1.0.0
 */
export * as OData from "./OData.js"

/**
 * OData-specific Effect Schema types for proper encoding/decoding of OData wire formats.
 *
 * OData V2 and V4 have different wire formats for dates, times, and numbers.
 * These schemas handle the transformation between wire format and Effect types.
 *
 * Uses Effect's built-in types for proper handling:
 * - DateTime.Utc / DateTime.Zoned for date/time values
 * - BigDecimal for precise decimal numbers (Int64, Decimal)
 * - Duration for time durations
 *
 * @since 1.0.0
 * @see https://odata2ts.github.io/docs/odata/odata-types
 */
export * as ODataSchema from "./ODataSchema.js"

/**
 * Shared OData URL value formatting for V2 and V4.
 *
 * Used by QueryBuilder (for $filter expressions), Operations (for function
 * parameters) and entity paths (for keys). Ensures consistent formatting of
 * values in OData URLs.
 *
 * Formatting helpers throw an `InvalidLiteralError` when a value cannot be
 * represented as a literal of the requested EDM type.
 *
 * @since 1.0.0
 */
export * as ODataUrlFormat from "./ODataUrlFormat.js"

/**
 * OData V4 client module.
 *
 * This module provides everything needed for OData V4 operations:
 * - Configuration context tag
 * - Response schemas for parsing OData responses
 * - Query options types
 * - Tree-shakable operation functions (get, post, patch, put, del)
 * - Utility functions for path building
 *
 * OData V4 uses different response formats than V2:
 * - Single entity: entity object with @odata.* annotations
 * - Collection: { value: [...], @odata.count?, @odata.nextLink? }
 * - Value: { value: T } or raw T for $value
 *
 * @example
 * ```ts
 * // Namespace import - nice autocomplete, tree-shakable
 * import { ODataV4 } from "@odata-effect/odata-effect"
 * const entity = yield* ODataV4.get("Products(123)", ProductSchema)
 * const items = yield* ODataV4.getCollection("Products", ProductSchema)
 *
 * // Direct import - maximum tree-shaking
 * import { get, ODataClientConfig } from "@odata-effect/odata-effect/ODataV4"
 * const entity = yield* get("Products(123)", ProductSchema)
 * ```
 *
 * @since 1.0.0
 */
export * as ODataV4 from "./ODataV4.js"

/**
 * OData Operations - Function Imports and Actions.
 *
 * OData V2: Function Imports (GET or POST, as declared by `m:HttpMethod`)
 * OData V4: Functions (GET, no side effects) and Actions (POST, with side effects)
 *
 * @since 1.0.0
 */
export * as Operations from "./Operations.js"

/**
 * Type-safe OData query builder using Effect Schema.
 *
 * This module provides a type-safe way to build OData queries based on
 * Effect Schema definitions. It uses the schema's structure to provide
 * compile-time type safety for $select, $filter, $expand, and $orderby.
 *
 * @since 1.0.0
 */
export * as QueryBuilder from "./QueryBuilder.js"

/**
 * SAP Gateway specifics: CSRF token handling.
 *
 * SAP Gateway rejects modifying requests (POST, PUT, PATCH, MERGE, DELETE,
 * `$batch`) that do not carry a valid `X-CSRF-Token`. The token is obtained by
 * sending `X-CSRF-Token: Fetch` on a safe request and is bound to the session
 * cookies, so in Node.js combine this with a cookie-aware client
 * (`HttpClient.withCookiesRef`). Browsers keep cookies automatically.
 *
 * @example
 * ```ts
 * import { Config, Sap } from "@odata-effect/odata-effect"
 * import * as FetchHttpClient from "effect/http/FetchHttpClient"
 * import * as Layer from "effect/Layer"
 *
 * const ODataLive = Sap.layerCsrfProtection.pipe(
 *   Layer.provideMerge(FetchHttpClient.layer),
 *   Layer.provideMerge(Layer.succeed(Config.ODataClientConfig, {
 *     baseUrl: "https://my-sap-host",
 *     servicePath: "/sap/opu/odata/sap/MY_SRV/",
 *     sapClient: "100"
 *   }))
 * )
 * ```
 *
 * @since 1.4.0
 */
export * as Sap from "./Sap.js"
