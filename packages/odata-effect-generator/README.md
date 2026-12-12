# @odata-effect/odata-effect-generator

Code generator for Effect-based OData service clients. It reads an OData `$metadata` XML file and generates TypeScript schemas, CRUD services, path builders, query helpers, and operations.

This is the recommended starting point for a new project because it turns service metadata into typed code.

## Install

Install it in the app or workspace where you want to generate code:

```bash
pnpm add -D @odata-effect/odata-effect-generator
pnpm add @odata-effect/odata-effect @odata-effect/odata-effect-promise effect@4.2.1 @effect/platform-node@4.2.1
```

## Step 1: Download Metadata

Save your service metadata as XML:

```bash
curl 'https://server.example.com/sap/opu/odata/sap/MY_SERVICE/$metadata' -o metadata.xml
```

If the endpoint needs authentication, download the same `$metadata` document using your normal authenticated HTTP client and save it locally.

## Step 2: Generate Code

Generate files directly into an existing app:

```bash
pnpm exec odata-effect-gen generate ./metadata.xml ./src/generated --files-only --force --config '{"esmExtensions": true}'
```

Generate a package-style folder instead:

```bash
pnpm exec odata-effect-gen generate ./metadata.xml ./packages/my-service-client --package-name @my-org/my-service-client --force
```

Use `--files-only` for application source folders. Omit it to create a self-contained ESM package (`package.json`, `tsconfig*.json` and sources) that does not depend on any parent configuration; see [Standalone packages](#standalone-packages).

## Step 3: Call The Generated Client

Promise-style application code:

```typescript
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient"
import { createODataRuntime, toPromise } from "@odata-effect/odata-effect-promise"
import { ProductService } from "./generated/index.js"

const runtime = createODataRuntime(
  {
    baseUrl: "https://server.example.com",
    servicePath: "/sap/opu/odata/sap/MY_SERVICE/"
  },
  NodeHttpClient.layer
)

try {
  const products = await ProductService.getAll({ $top: 10 }).pipe(toPromise(runtime))
  const product = await ProductService.getById("123").pipe(toPromise(runtime))
  console.log({ product, products })
} finally {
  await runtime.dispose()
}
```

Effect-style code:

```typescript
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient"
import { Config } from "@odata-effect/odata-effect"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { ProductService } from "./generated/index.js"

const Live = Layer.merge(
  Layer.succeed(Config.ODataClientConfig, {
    baseUrl: "https://server.example.com",
    servicePath: "/sap/opu/odata/sap/MY_SERVICE/"
  }),
  NodeHttpClient.layer
)

const program = ProductService.getAll({ $top: 10 })
const products = await Effect.runPromise(program.pipe(Effect.provide(Live)))
```

Generated service names are based on entity set names. For example, an entity set named `Products` becomes `ProductService`.

Generated models use TypeScript-style property names. By default the first letter is lowercased (`Name` becomes `name`, `ProductID` becomes `productID`, `ID` becomes `iD`); enable [`naming.acronymAwareCamelCase`](#naming-options) for `id` / `productId`. The generated schemas encode and decode the original OData property names for you.

## Generated Files

| File                   | Description                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `Models.ts`            | Facade re-exporting all model schema values and types.                                            |
| `Models.<Type>.ts`     | Runtime schema for one entity, complex type, or enum, with its create/editable/ID variants.       |
| `QueryModels.ts`       | Type-safe query builders for filter, select, expand, V4 nested expanding, orderby, top, and skip. |
| `Services.ts`          | Facade for CRUD services and standalone functions.                                                |
| `Services.<Set>.ts`    | CRUD service and functions for one entity set, or get/update functions for one V4 singleton.      |
| `PathBuilders.ts`      | Tree-shakable navigation path builders with terminal fetch helpers.                               |
| `Operations.ts`        | Facade for operations, when present.                                                              |
| `Operations.<Name>.ts` | One function import, V4 function or V4 action (bound or unbound).                                 |
| `index.ts`             | Re-exports the generated API.                                                                     |

## Service Functions

Use generated services for normal CRUD operations:

```typescript
const products = await ProductService.getAll({ $top: 10 }).pipe(toPromise(runtime))
const product = await ProductService.getById(123).pipe(toPromise(runtime))
const created = await ProductService.create({ name: "Notebook" }).pipe(toPromise(runtime))
await ProductService.update(123, { name: "Updated" }, { headers: { "If-Match": etag } }).pipe(toPromise(runtime))
await ProductService.delete(123).pipe(toPromise(runtime))
```

The same functions are exported standalone (`getAllProduct`, `getByIdProduct`, `createProduct`, `updateProduct`, `deleteProduct`, ...). `getById` fails with `EntityNotFoundError` on 404.

Keys are typed from the metadata: a single key accepts the plain value or `{ key: value }`, composite keys take a record. Keys are serialized according to their EDM type, for example `Products(123)`, `Orders(guid'…')` (V2), `Events(2024-01-02T03%3A04%3A05.000%2B00%3A00)` (V4 `DateTimeOffset`), `Counters(123L)` (V2 `Int64`). Values that cannot be formatted fail with `InvalidLiteralError` before any request is sent. Entity sets without keys only get `getAll` and `create`.

V4 singletons get `get<Name>`, `get<Name>WithSchema` and `update<Name>` functions, for example `getMe()` and `updateMe({ ... })`.

## Path Builders

Use path builders when you need typed navigation across relationships:

```typescript
import { pipe } from "effect/Function"
import { byKey, byTripKey, fetchCollection, Flight, People, planItems, trips } from "./generated/index.js"

const flights = await pipe(
  People,
  byKey("russellwhyte"),
  trips,
  byTripKey(0),
  planItems,
  fetchCollection(Flight),
  toPromise(runtime)
)
```

The path type tracks both the current entity type and whether the path is a collection, so TypeScript rejects invalid navigation. `byKey` accepts a raw string or number; `by<Entity>Key` accepts the entity's typed key (or key record) and formats it according to the key's EDM type. Because the typed variants format eagerly, they throw `InvalidLiteralError` for values that cannot be represented. Derived types are reachable with casts such as `asFlight`; singletons have roots too (`Me`).

If a navigation property name is declared by more than one entity type, its function is qualified with the source entity name (for example `orderItems` and `invoiceItems` instead of two `items`).

## Type-Safe Queries

Use generated query models instead of hand-written query strings when possible:

```typescript
import { productQuery } from "./generated/index.js"

const query = productQuery()
  .filter((q) => q.name.contains("Notebook"))
  .orderBy((q) => q.name.asc())
  .top(10)
  .build()

const products = await ProductService.getAll(query).pipe(toPromise(runtime))
```

Filter literals are formatted from the property's EDM type (dates, GUIDs, `Int64`/`Decimal`, enums). `$select` changes the response shape, so use it with a projection schema, see [Projected reads](#projected-reads).

For OData V4 services, use `expanding` when an expanded navigation target needs its own filter, ordering, or paging options:

```typescript
import { personQuery, PersonService } from "./generated/index.js"

const query = personQuery()
  .expanding("trips", (trips, qTrip) =>
    trips
      .filter(qTrip.budget.gt(1000))
      .orderBy(qTrip.startsAt.desc())
      .top(5))
  .build()

const people = await PersonService.getAll(query).pipe(toPromise(runtime))
```

The expanded builder is typed from the generated navigation property. The callback receives a query builder and the generated query paths of the target, while the final query uses the original OData names. For V2 services, use `expand("trips")`; nested `expanding(...)` emits V4 inline expand options.

Attach query options inside path-builder pipes with `withQueryOptions`:

```typescript
const myTrips = await pipe(
  People,
  byKey("russellwhyte"),
  trips,
  withQueryOptions({ $filter: "Budget gt 1000", $orderby: "StartsAt desc" }),
  fetchCollection(Trip),
  toPromise(runtime)
)
```

### Projected reads

When using `$select` (including inside `$expand`), supply a schema for the actual response rather than the full generated entity:

```typescript
const summary = Schema.Struct({ id: Schema.Number }).pipe(Schema.encodeKeys({ id: "ID" }))
const rows = yield * ProductService.getAllWithSchema(summary, productQuery().select("iD").build())
```

`getByIdWithSchema(id, schema, options)` supports single-entity projections; the standalone equivalents are `getAllProductWithSchema` and `getByIdProductWithSchema`. Ordinary generated reads reject `$select` with `InvalidQueryError` before sending a request.

## Operations

Function imports (V2) and functions/actions (V4) are exported from `Operations.ts` and the `Operations` namespace:

```typescript
import { Operations } from "./generated/index.js"

const result = await Operations.getProductsByRating({ rating: 5 }).pipe(toPromise(runtime))
await Operations.resetDataSource().pipe(toPromise(runtime))
```

- Parameters are passed as one object typed by a `<Name>Params` interface and serialized according to their EDM types.
- V2 function imports use the HTTP method from `m:HttpMethod` (default `GET`).
- Unbound V4 operations are called through their `FunctionImport` / `ActionImport` name. Overloads get distinct names (the first keeps the plain name, later ones are named after their binding type or parameters, e.g. `findWithTermAndShade`).
- Bound V4 operations take the binding path as their first argument, built with the path builders:

```typescript
import { pipe } from "effect/Function"
import { byKey, Operations, People } from "./generated/index.js"

const airline = await Operations.getFavoriteAirline(pipe(People, byKey("russellwhyte"))).pipe(toPromise(runtime))
```

Failures are typed as `FunctionImportError` (V2) or `V4OperationError` (V4).

Not generated (these operations are skipped): V4 functions with structured or collection parameters, operations bound to complex types or collections of complex types, V3 actions and V3 bindable function imports.

## Supported Metadata

- OData V2, V4 and V4.01 (`Version="4.01"`). OData V3 metadata is generated with V2 conventions.
- Namespace prefixes are resolved by URI, so documents using other prefixes than `edmx:`/`m:`/`sap:` work.
- Schema aliases, `TypeDefinition`s (mapped to their underlying type), inheritance (flattened into derived types), multiple schemas.
- Flags enums are decoded as comma-separated member lists.
- Nullable properties, including collection properties, decode as optional and nullable (`ReadonlyArray<T> | null | undefined` for collections). Navigation properties are always optional, because they are only present when expanded.

### Name resolution

Generated names are allocated so that they never collide with each other, with TypeScript reserved words or with names the generated modules import (`Schema`, `Effect`, `DateTime`, ...). Names that are already valid and unique are left unchanged. Conflicts are resolved in this order: the namespace-qualified name (`Other.A` becomes `OtherA`, an entity named `Schema` becomes `MyNSSchema`), then a trailing underscore or numeric suffix (`delete` becomes `delete_`). Names starting with a digit get a `_` prefix. Use [overrides](#cli-reference) to pick names yourself.

## CLI Reference

```bash
odata-effect-gen generate <metadata-path> <output-dir> [options]
```

| Option                    | Description                                                      |
| ------------------------- | ---------------------------------------------------------------- |
| `--service-name <name>`   | Override the service name. Defaults to the EntityContainer name. |
| `--package-name <name>`   | Package name for standalone package generation.                  |
| `--force`                 | Overwrite existing files.                                        |
| `--files-only`            | Generate only source files directly into `output-dir`.           |
| `--config <json-or-path>` | JSON string or path to a JSON config file (see below).           |
| `--version`               | Print the generator version.                                     |

Config file (all keys optional; unknown keys are rejected):

```json
{
  "esmExtensions": true,
  "naming": {
    "acronymAwareCamelCase": true,
    "smartSingularize": true
  },
  "overrides": {
    "properties": { "ID": "id", "SKU": "sku" },
    "entities": {
      "BusinessPartner": { "name": "Partner", "properties": { "BP_ID": "partnerId" } }
    },
    "complexTypes": {
      "Address": { "name": "PostalAddress", "properties": { "Zip": "postalCode" } }
    },
    "operations": {
      "GetProductsByRating": { "name": "productsByRating", "parameters": { "rating": "minRating" } }
    }
  }
}
```

- `esmExtensions`: emit `.js` in relative imports. Defaults to `true` for packages and `false` with `--files-only`.
- `overrides.properties`: global property renames, keyed by OData name. Entity/complex-type `properties` take precedence.
- `overrides.entities` / `overrides.complexTypes`: rename a type (keyed by its OData name) and its properties.
- `overrides.operations`: rename an operation and its parameters.

#### Naming options

Both default to `false`, which keeps the names of earlier generator versions.

- `acronymAwareCamelCase`: lowercase leading acronyms, so `ID` becomes `id`, `ProductID` becomes `productId` and `URLPath` becomes `urlPath`.
- `smartSingularize`: better service names from entity set names, e.g. `Status` stays `StatusService` (instead of `StatuService`) and `People` becomes `PersonService`.

## Tree Shaking

Every entity, complex type, enum, entity set and operation lives in its own module; the `Models`, `Services`, `Operations` and `index` facades re-export them. Model modules import only the schemas they reference, and query models and path builders only import model types.

Prefer named imports, through the facades or directly from a module:

```typescript
import { Product } from "./generated/Models.Product.js"
import { getProductsByRating } from "./generated/Operations.getProductsByRating.js"
import { getAllProduct, ProductService } from "./generated/Services.js"
```

Passing the whole `Operations` namespace around, or importing facades in unbundled ESM, keeps more code. Keep `/*#__PURE__*/` comments if you transpile generated code before bundling. Generated packages declare `sideEffects: false`; for `--files-only` output this depends on your own package configuration.

Regenerate with `--force` after metadata changes. Generation does not delete files of removed types, so prefer a clean output directory.

## Create and Update Inputs

Each entity has a `Create<Entity>` schema for creation and `Editable<Entity>` / `PartialEditable<Entity>` schemas for updates. Create inputs include writable keys; update inputs exclude keys. `Core.Computed` annotations exclude server-generated fields, while SAP `sap:creatable` / `sap:updatable` and `Core.Immutable` govern write eligibility.

## Standalone Packages

Without `--files-only`, generation creates a self-contained ESM package. Run `npm install`, `npm run check` and `npm run build` in the output directory. The package builds JavaScript and declarations into `dist` and exports every module as a subpath.

`effect` and `@odata-effect/odata-effect` are `peerDependencies`, so your application must install them (once) itself; a second copy would break service tags and schema identity. Generated code requires `@odata-effect/odata-effect` 1.4.0 or newer.

## Troubleshooting

| Problem                            | What to check                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Generated imports fail in Node ESM | Use `--config '{"esmExtensions": true}'`.                                                                    |
| `ProductService` does not exist    | Service names are singularized from entity set names; check the set name or `naming.smartSingularize`.       |
| A name ends with `_` or a suffix   | It collided with another name or reserved word; see [Name resolution](#name-resolution) and use overrides.   |
| Request URL is wrong               | `baseUrl` should be host only; `servicePath` should be the OData service root; generated paths are relative. |
| Metadata download fails            | Download `$metadata` with the same authentication method your SAP service requires.                          |

## License

MIT
