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
import type * as Effect from "effect/Effect"
import type * as HttpBody from "effect/http/HttpBody"
import type * as HttpClient from "effect/http/HttpClient"
import type * as HttpClientError from "effect/http/HttpClientError"
import type * as Schema from "effect/Schema"
import type { ODataClientConfig } from "./Config.js"
import type {
  EntityNotFoundError,
  InvalidLiteralError,
  InvalidQueryError,
  ODataError,
  ParseError,
  SapError
} from "./Errors.js"
import { type CrudBackend, hasProjection, makeCrud, projectionError } from "./internal/crud.js"
import * as OData from "./OData.js"
import type { ODataQueryOptions, ODataRequestOptions } from "./OData.js"
import type { EntityKey as EntityKey_ } from "./ODataUrlFormat.js"

// ============================================================================
// Types
// ============================================================================

/**
 * Key type for entity path building: a single key value, or an object of key
 * property name → value (required for composite keys).
 *
 * @since 1.0.0
 * @category models
 */
export type EntityKey = EntityKey_

/**
 * Configuration for creating a CRUD service.
 *
 * @since 1.0.0
 * @category models
 */
export interface CrudConfig<
  TEntity,
  TEntityInput,
  TEditable,
  TEditableInput,
  TId,
  TCreate = TEditable,
  TCreateInput = TEditableInput
> {
  /** The entity set path (e.g., "Products", "Categories") */
  readonly path: string
  /** Entity type name reported by `EntityNotFoundError`; defaults to `path`. */
  readonly entityType?: string | undefined
  /** Schema for the entity type */
  readonly schema: Schema.Codec<TEntity, TEntityInput>
  /** Schema for creating/updating entities */
  readonly editableSchema: Schema.Codec<TEditable, TEditableInput>
  /** Optional create schema; defaults to editableSchema for existing callers. */
  readonly createSchema?: Schema.Codec<TCreate, TCreateInput> | undefined
  /** Optional schema for partial update bodies. Required when editableSchema is not a Struct. */
  readonly partialEditableSchema?:
    | Schema.Codec<
      { readonly [K in keyof TEditable]?: TEditable[K] | undefined },
      { readonly [K in keyof TEditableInput]?: TEditableInput[K] | undefined }
    >
    | undefined
  /**
   * EDM type of each key property (e.g. `{ ID: "Edm.Guid" }`), used to format
   * keys whose type cannot be inferred from the JavaScript value.
   */
  readonly keyTypes?: Readonly<Record<string, string>> | undefined
  /** Function to convert ID to entity key */
  readonly idToKey: (id: TId) => EntityKey
}

/**
 * Error type for CRUD operations.
 *
 * @since 1.0.0
 * @category errors
 */
export type CrudError =
  | HttpClientError.HttpClientError
  | HttpBody.HttpBodyError
  | ParseError
  | SapError
  | ODataError
  | InvalidLiteralError
  | InvalidQueryError

/**
 * Context required for CRUD operations.
 *
 * @since 1.0.0
 * @category context
 */
export type CrudContext = ODataClientConfig | HttpClient.HttpClient

/**
 * CRUD service interface.
 *
 * @since 1.0.0
 * @category models
 */
export interface CrudService<TEntity, TEditable, TId, TCreate = TEditable> {
  /** Fetch all entities (first page). `$select` requires `getAllWithSchema`. */
  readonly getAll: (
    options?: ODataQueryOptions
  ) => Effect.Effect<ReadonlyArray<TEntity>, CrudError, CrudContext>

  /** Fetch a single entity by ID; fails with `EntityNotFoundError` on 404. */
  readonly getById: (
    id: TId,
    options?: ODataQueryOptions
  ) => Effect.Effect<TEntity, CrudError | EntityNotFoundError, CrudContext>

  /** Fetch a projection using an explicit response schema. */
  readonly getAllWithSchema: <A, I, R>(
    schema: Schema.Codec<A, I, R>,
    options?: ODataQueryOptions
  ) => Effect.Effect<ReadonlyArray<A>, CrudError, CrudContext | R>

  /** Fetch a single projected entity using an explicit response schema. */
  readonly getByIdWithSchema: <A, I, R>(
    id: TId,
    schema: Schema.Codec<A, I, R>,
    options?: ODataQueryOptions
  ) => Effect.Effect<A, CrudError, CrudContext | R>

  /** Create a new entity */
  readonly create: (
    entity: TCreate
  ) => Effect.Effect<TEntity, CrudError, CrudContext>

  /** Update an existing entity (MERGE). Pass `etag` / `forceUpdate` for `If-Match`. */
  readonly update: (
    id: TId,
    entity: Partial<TEditable>,
    requestOptions?: ODataRequestOptions
  ) => Effect.Effect<void, CrudError, CrudContext>

  /** Delete an entity. Pass `etag` / `forceUpdate` for `If-Match`. */
  readonly delete: (
    id: TId,
    requestOptions?: ODataRequestOptions
  ) => Effect.Effect<void, CrudError, CrudContext>
}

// ============================================================================
// Factory
// ============================================================================

const backend: CrudBackend = {
  buildPath: OData.buildEntityPath,
  get: (path, schema, options) => OData.get(path, schema as Schema.Codec<unknown, unknown, unknown>, options),
  getCollection: (path, schema, options) =>
    OData.getCollection(path, schema as Schema.Codec<unknown, unknown, unknown>, options),
  post: (path, body, bodySchema, responseSchema) =>
    OData.post(
      path,
      body,
      bodySchema as Schema.Codec<unknown, unknown>,
      responseSchema as Schema.Codec<unknown, unknown, unknown>
    ),
  patch: (path, body, bodySchema, requestOptions) =>
    OData.patch(path, body, bodySchema as Schema.Codec<unknown, unknown>, requestOptions),
  del: (path, requestOptions) => OData.del(path, requestOptions)
}

/**
 * Create a CRUD service for an OData V2 entity set.
 *
 * @since 1.0.0
 * @category factory
 */
export const crud = <
  TEntity,
  TEntityInput,
  TEditable,
  TEditableInput,
  TId,
  TCreate = TEditable,
  TCreateInput = TEditableInput
>(
  config: CrudConfig<TEntity, TEntityInput, TEditable, TEditableInput, TId, TCreate, TCreateInput>
): CrudService<TEntity, TEditable, TId, TCreate> =>
  makeCrud(backend, config) as unknown as CrudService<TEntity, TEditable, TId, TCreate>

/**
 * Read a full collection, rejecting projections without an explicit response schema.
 *
 * @since 1.3.0
 * @category operations
 */
export const readCollection = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataQueryOptions
): Effect.Effect<ReadonlyArray<A>, CrudError, CrudContext | R> =>
  hasProjection(options) ? projectionError("getAllWithSchema") : OData.getCollection(path, schema, options)

/**
 * Read a full entity, rejecting projections without an explicit response schema.
 *
 * @since 1.3.0
 * @category operations
 */
export const readOne = <A, I, R>(
  path: string,
  schema: Schema.Codec<A, I, R>,
  options?: ODataQueryOptions
): Effect.Effect<A, CrudError, CrudContext | R> =>
  hasProjection(options) ? projectionError("getByIdWithSchema") : OData.get(path, schema, options)
