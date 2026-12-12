import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as Struct from "effect/Struct"
import { EntityNotFoundError, InvalidQueryError } from "../Errors.js"
import type { EntityKey } from "../ODataUrlFormat.js"

/** @internal */
export interface ProjectionOptions {
  readonly $select?: string | undefined
  readonly $expand?: string | undefined
}

/** @internal */
export const hasProjection = (options?: ProjectionOptions): boolean =>
  (!!options?.$select && options.$select !== "*") || /\$select\s*=/.test(options?.$expand ?? "")

/** @internal */
export const projectionError = (alternative: string) =>
  Effect.fail(
    new InvalidQueryError({
      message: `Projected reads ($select) require ${alternative} with a schema matching the projection`
    })
  )

type StructEditableSchema = Schema.Top & {
  readonly mapFields: (f: (fields: Schema.Struct.Fields) => Schema.Struct.Fields) => Schema.Top
}

/**
 * Derive the schema for partial update bodies from an editable struct schema.
 * Non-struct schemas must provide `partialEditableSchema` explicitly.
 *
 * @internal
 */
export const partialSchema = <TEditable, TEditableInput>(
  schema: Schema.Codec<TEditable, TEditableInput>
): Schema.Codec<Partial<TEditable>, Partial<TEditableInput>> => {
  if ("mapFields" in schema && typeof schema.mapFields === "function") {
    return (schema as unknown as StructEditableSchema).mapFields(
      Struct.map(Schema.optional)
    ) as unknown as Schema.Codec<
      Partial<TEditable>,
      Partial<TEditableInput>
    >
  }
  throw new Error(
    "crud: editableSchema is not a Struct; provide partialEditableSchema for partial updates"
  )
}

/** @internal */
export interface RequestOptions {
  readonly etag?: string | undefined
  readonly forceUpdate?: boolean | undefined
}

/** @internal */
export interface CrudBackend {
  readonly buildPath: (
    entitySet: string,
    id: EntityKey,
    options?: { readonly keyTypes?: Readonly<Record<string, string>> | undefined }
  ) => string
  readonly get: (path: string, schema: Schema.Top, options?: object) => Effect.Effect<unknown, unknown, unknown>
  readonly getCollection: (
    path: string,
    schema: Schema.Top,
    options?: object
  ) => Effect.Effect<unknown, unknown, unknown>
  readonly post: (
    path: string,
    body: unknown,
    bodySchema: Schema.Top,
    responseSchema: Schema.Top
  ) => Effect.Effect<unknown, unknown, unknown>
  readonly patch: (
    path: string,
    body: unknown,
    bodySchema: Schema.Top,
    requestOptions?: RequestOptions
  ) => Effect.Effect<unknown, unknown, unknown>
  readonly del: (path: string, requestOptions?: RequestOptions) => Effect.Effect<unknown, unknown, unknown>
}

/** @internal */
export interface CrudSettings {
  readonly path: string
  readonly entityType?: string | undefined
  readonly schema: Schema.Top
  readonly editableSchema: Schema.Top
  readonly createSchema?: Schema.Top | undefined
  readonly partialEditableSchema?: Schema.Top | undefined
  readonly keyTypes?: Readonly<Record<string, string>> | undefined
  readonly idToKey: (id: never) => EntityKey
}

const isNotFound = (error: unknown): boolean =>
  typeof error === "object" && error !== null && "status" in error && error.status === 404 &&
  "_tag" in error && (error._tag === "ODataError" || error._tag === "SapError")

const describeKey = (key: EntityKey): string => {
  try {
    return JSON.stringify(key) ?? String(key)
  } catch {
    return String(key)
  }
}

/**
 * Implementation shared by the V2 and V4 CRUD factories.
 *
 * @internal
 */
export const makeCrud = (backend: CrudBackend, settings: CrudSettings) => {
  const keyOptions = { keyTypes: settings.keyTypes }
  const entityPath = (id: unknown) => {
    const key = settings.idToKey(id as never)
    return { key, path: backend.buildPath(settings.path, key, keyOptions) }
  }
  // Lazily derived so a non-struct editable schema only fails when update is used.
  let partial: Schema.Top | undefined = settings.partialEditableSchema
  const partialBody = () => (partial ??= partialSchema(settings.editableSchema as Schema.Codec<unknown, unknown>))

  // Building a path can throw (e.g. InvalidLiteralError for a malformed GUID):
  // defer it so the failure becomes a typed error of the returned Effect.
  const withPath = <A, E, R>(id: unknown, f: (path: string, key: EntityKey) => Effect.Effect<A, E, R>) =>
    Effect.suspend(() => {
      const { key, path } = entityPath(id)
      return f(path, key)
    }).pipe(
      Effect.catchDefect((defect) =>
        typeof defect === "object" && defect !== null && "_tag" in defect && defect._tag === "InvalidLiteralError"
          ? Effect.fail(defect as never)
          : Effect.die(defect)
      )
    )

  return {
    getAll: (options?: ProjectionOptions) =>
      hasProjection(options)
        ? projectionError("getAllWithSchema")
        : backend.getCollection(settings.path, settings.schema, options),

    getById: (id: unknown, options?: ProjectionOptions) =>
      hasProjection(options)
        ? projectionError("getByIdWithSchema")
        : withPath(id, (path, key) =>
          backend.get(path, settings.schema, options).pipe(
            Effect.catchIf(isNotFound, () =>
              Effect.fail(
                new EntityNotFoundError({ entityType: settings.entityType ?? settings.path, id: describeKey(key) })
              ))
          )),

    getAllWithSchema: (schema: Schema.Top, options?: ProjectionOptions) =>
      backend.getCollection(settings.path, schema, options),

    getByIdWithSchema: (id: unknown, schema: Schema.Top, options?: ProjectionOptions) =>
      withPath(id, (path) => backend.get(path, schema, options)),

    create: (entity: unknown) =>
      backend.post(settings.path, entity, settings.createSchema ?? settings.editableSchema, settings.schema),

    update: (id: unknown, entity: unknown, requestOptions?: RequestOptions) =>
      withPath(id, (path) => Effect.suspend(() => backend.patch(path, entity, partialBody(), requestOptions))),

    delete: (id: unknown, requestOptions?: RequestOptions) => withPath(id, (path) => backend.del(path, requestOptions))
  }
}
