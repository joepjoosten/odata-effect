# @odata-effect/odata-effect

Core Effect-based OData client infrastructure for SAP OData V2 and V4 services.

Use this package directly when you already write Effect programs, need low-level OData operations, or want to build your own generated/client layer. If you mainly want a typed client from service metadata, start with `@odata-effect/odata-effect-generator`.

## Install

`effect` is a peer dependency, so your application and this library share one copy of Effect. For Node.js:

```bash
pnpm add @odata-effect/odata-effect effect@^4.2.1 @effect/platform-node@^4.2.1
```

The core package is platform-independent. Node.js users normally provide `NodeHttpClient.layerUndici` from `@effect/platform-node/NodeHttpClient`; browsers and Bun can use `FetchHttpClient.layer` from `effect/http/FetchHttpClient`.

## First Request

Every request needs:

| Item           | Example                          | Notes                                                                   |
| -------------- | -------------------------------- | ----------------------------------------------------------------------- |
| `baseUrl`      | `https://server.example.com`     | Protocol and host.                                                      |
| `servicePath`  | `/sap/opu/odata/sap/MY_SERVICE/` | OData service root. Leading/trailing slashes are normalized.            |
| operation path | `Products` or `Products('123')`  | Relative to the service root. Absolute URLs (e.g. next links) are kept. |
| schema         | `Schema.Struct(...)`             | Used to decode and validate the response body.                          |

```typescript
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient"
import { Config, OData } from "@odata-effect/odata-effect"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"

const Product = Schema.Struct({
  ProductID: Schema.String,
  Name: Schema.String
})

const Live = Layer.merge(
  Layer.succeed(Config.ODataClientConfig, {
    baseUrl: "https://server.example.com",
    servicePath: "/sap/opu/odata/sap/MY_SERVICE/"
  }),
  NodeHttpClient.layerUndici
)

const program = OData.getCollection("Products", Product, { $top: 10 })

const products = await Effect.runPromise(program.pipe(Effect.provide(Live)))
```

Use `ODataV4` for V4 services:

```typescript
import { ODataV4 } from "@odata-effect/odata-effect"

const product = await Effect.runPromise(
  ODataV4.get("Products(1)", Product).pipe(Effect.provide(Live))
)
```

### Configuration

| Option         | Purpose                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------- |
| `baseUrl`      | Protocol and host.                                                                       |
| `servicePath`  | Service root path.                                                                       |
| `useTunneling` | Send PUT, PATCH and DELETE as `POST` with `X-HTTP-Method` (for proxies that block them). |
| `sapClient`    | Adds `sap-client=<value>` to every request.                                              |

## Main Modules

| Module            | Purpose                                                                                |
| ----------------- | -------------------------------------------------------------------------------------- |
| `Config`          | Provides `ODataClientConfig`, the service configuration context.                       |
| `OData`           | V2 operations: `get`, `getCollection(Paged)`, `streamCollection`, `post`, `patch`, …   |
| `ODataV4`         | V4 operations and V4 response handling.                                                |
| `ODataSchema`     | OData wire-format schemas for V2/V4 date, time, duration, decimal, and Int64 values.   |
| `ODataUrlFormat`  | Literal and entity-key formatting (`guid'…'`, `datetime'…'`, `123L`, …).               |
| `Crud` / `CrudV4` | Factories for entity-set CRUD services.                                                |
| `QueryBuilder`    | Type-safe filter, select, expand, V4 nested expanding, orderby, top, and skip helpers. |
| `Batch`           | V2 multipart batch and V4 multipart/JSON batch support.                                |
| `Media`           | Media entity download, stream, upload, update, and delete helpers.                     |
| `Operations`      | Function imports, functions, and actions.                                              |
| `Sap`             | SAP Gateway CSRF token handling.                                                       |
| `Errors`          | `ParseError`, `SapError`, `ODataError`, `EntityNotFoundError`, … (see below).          |

## Entity Keys

Keys are formatted from their JavaScript value. For types that cannot be inferred (a GUID is just a string, an `Edm.Int64` may be a number) pass the EDM type of each key property:

```typescript
OData.buildEntityPath("Orders", { OrderID: guid }, { keyTypes: { OrderID: "Edm.Guid" } })
// Orders(guid'0b6a6c14-…')      (V4 with buildEntityPathV4: Orders(0b6a6c14-…))

OData.buildEntityPath("Items", { OrderID: 1, ItemNo: "10" })
// Items(OrderID=1,ItemNo='10')
```

`DateTime`, `Duration`, `BigDecimal` and `ODataSchema.Int64` key values are supported. Values that cannot be serialized (e.g. a malformed GUID) raise an `InvalidLiteralError`; operations surface it as a typed failure.

## Query Options

```typescript
const products = await Effect.runPromise(
  OData.getCollection("Products", Product, {
    $filter: "Name eq 'Notebook'",
    $orderby: "Name asc",
    $top: 20
  }).pipe(Effect.provide(Live))
)
```

V4 additionally supports `$count`, `$search`, `$compute`, and `$apply` through `ODataV4` query options. In V2, `$count: true` is sent as `$inlinecount=allpages`.

## Paging

`getCollection` returns the first page. `getCollectionPaged` also returns `count` and `nextLink`; `getNextPage(nextLink, schema)` fetches the next page, and `streamCollection` follows all pages:

```typescript
import * as Stream from "effect/Stream"

const all = await Effect.runPromise(
  OData.streamCollection("Products", Product).pipe(Stream.runCollect, Effect.provide(Live))
)
```

Next links are resolved against your configured service root, so internal host names in server-generated links are not followed.

## Type-Safe Query Builder

Generated query models use `QueryBuilder` so query options can be built from TypeScript property names while still emitting OData path names. The builder is immutable: every call returns a new builder, so a base query can be reused.

```typescript
import { personQuery } from "./generated/index.js"

const query = personQuery()
  .select("userName")
  .expanding("trips", (trips, qTrip) =>
    trips
      .select("description", "budget")
      .filter(qTrip.budget.gt(1000))
      .orderBy(qTrip.startsAt.desc())
      .top(5))
  .build()
```

`expand("trips")` is usable for normal navigation expansion. `expanding("trips", ...)` is for OData V4 services because it emits V4 inline nested expand options such as `Trips($select=Description,Budget;$filter=Budget gt 1000)`.

Generated query paths carry their OData version and EDM type. For manually created paths, supply them explicitly, for example `new DateTimePath("Birthday", { version: "V2", edmType: "Edm.DateTime" })`; paths without options format literals for OData V4.

## Writes

```typescript
const EditableProduct = Schema.Struct({
  Name: Schema.String
})

const created = await Effect.runPromise(
  OData.post("Products", { Name: "Notebook" }, EditableProduct, Product).pipe(Effect.provide(Live))
)

await Effect.runPromise(
  OData.patch("Products('123')", { Name: "Updated" }, EditableProduct, { etag: "W/\"1\"" }).pipe(
    Effect.provide(Live)
  )
)
```

For OData V2, `patch` uses `POST` with `X-HTTP-Method: MERGE`; `put` replaces the entity. `etag` sets `If-Match`, `forceUpdate` sends `If-Match: *`. CRUD services accept the same options on `update` and `delete`.

## Errors

| Error                 | When                                                                                          |
| --------------------- | --------------------------------------------------------------------------------------------- |
| `ParseError`          | The response body did not match the schema.                                                   |
| `SapError`            | The service answered with an SAP Gateway error payload (`code`, `message`, `details`, …).     |
| `ODataError`          | Any other failure. `status`, `responseBody` and, for V4 error payloads, `code` and `details`. |
| `EntityNotFoundError` | A CRUD service's `getById` got a 404.                                                         |
| `InvalidLiteralError` | A key or parameter value could not be serialized.                                             |
| `InvalidQueryError`   | Query options that cannot be used with the operation (e.g. `$select` on `getAll`).            |

## SAP Gateway: CSRF Tokens

SAP Gateway rejects modifying requests without an `X-CSRF-Token`. `Sap.layerCsrfProtection` fetches the token from the service root, sends it on POST/PUT/PATCH/MERGE/DELETE, and refreshes it once when the server answers `403 X-CSRF-Token: Required`:

```typescript
import { Sap } from "@odata-effect/odata-effect"

const ConfigLive = Layer.succeed(Config.ODataClientConfig, {
  baseUrl: "https://my-sap-host",
  servicePath: "/sap/opu/odata/sap/MY_SERVICE/",
  sapClient: "100"
})

const Live = Layer.merge(
  ConfigLive,
  Sap.layerCsrfProtection.pipe(Layer.provide(Layer.merge(ConfigLive, NodeHttpClient.layerUndici)))
)
```

The token is bound to the session cookies. Browsers keep them automatically; in Node.js wrap your client with `HttpClient.withCookiesRef` so cookies are sent back.

## Generated Clients

The core package is what generated clients call under the hood. A generated `ProductService` is a typed wrapper around `Crud.crud` / `CrudV4.crud` and the `Operations` executors.

## License

MIT
