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
import type * as Effect from "effect/Effect"
import type * as HttpBody from "effect/http/HttpBody"
import type * as HttpClient from "effect/http/HttpClient"
import type * as HttpClientError from "effect/http/HttpClientError"
import type * as Schema from "effect/Schema"
import type { ODataClientConfig } from "./Config.js"
import type { CrudConfig } from "./Crud.js"
import type { EntityNotFoundError, InvalidLiteralError, InvalidQueryError, ODataError, ParseError } from "./Errors.js"
import { type CrudBackend, hasProjection, makeCrud, projectionError } from "./internal/crud.js"
import type { EntityKey as EntityKey_ } from "./ODataUrlFormat.js"
import * as OData from "./ODataV4.js"
import type {
  ODataV4QueryOptions as ODataQueryOptions,
  ODataV4RequestOptions as ODataRequestOptions
} from "./ODataV4.js"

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
 * Configuration for creating a CRUD service (shared with the V2 factory).
 *
 * @since 1.0.0
 * @category models
 */
export type { CrudConfig }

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

  /** Update an existing entity (PATCH). Pass `etag` / `forceUpdate` for `If-Match`. */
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
  buildPath: OData.buildEntityPathV4,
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
 * Create a CRUD service for an OData V4 entity set.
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
