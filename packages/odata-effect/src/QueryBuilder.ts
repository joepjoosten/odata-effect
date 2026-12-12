/**
 * Type-safe OData query builder using Effect Schema.
 *
 * This module provides a type-safe way to build OData queries based on
 * Effect Schema definitions. It uses the schema's structure to provide
 * compile-time type safety for $select, $filter, $expand, and $orderby.
 *
 * @since 1.0.0
 */
import type * as BigDecimal from "effect/BigDecimal"
import type * as DateTime from "effect/DateTime"
import type * as Duration from "effect/Duration"
import { InvalidQueryError } from "./Errors.js"
import type { Int64 } from "./ODataSchema.js"
import { escapeString, formatTypedUrlValue, type LiteralOptions, type UrlValue } from "./ODataUrlFormat.js"

// ============================================================================
// Filter Expressions
// ============================================================================

/**
 * Represents an OData filter expression.
 *
 * @since 1.0.0
 * @category filter
 */
export class FilterExpression {
  constructor(readonly expression: string) {}

  /**
   * Combines this filter with another using AND.
   */
  and(other: FilterExpression): FilterExpression {
    return new FilterExpression(`(${this.expression}) and (${other.expression})`)
  }

  /**
   * Combines this filter with another using OR.
   */
  or(other: FilterExpression): FilterExpression {
    return new FilterExpression(`(${this.expression}) or (${other.expression})`)
  }

  /**
   * Negates this filter.
   */
  not(): FilterExpression {
    return new FilterExpression(`not (${this.expression})`)
  }

  toString(): string {
    return this.expression
  }
}

// ============================================================================
// Path Classes for Type-Safe Filtering
// ============================================================================

/**
 * Base path class for all property paths.
 *
 * @since 1.0.0
 * @category paths
 */
abstract class BasePath {
  constructor(readonly path: string, readonly options?: LiteralOptions) {}

  protected format(value: UrlValue): string {
    return formatTypedUrlValue(value, this.options)
  }

  /**
   * Check if the value is null.
   */
  isNull(): FilterExpression {
    return new FilterExpression(`${this.path} eq null`)
  }

  /**
   * Check if the value is not null.
   */
  isNotNull(): FilterExpression {
    return new FilterExpression(`${this.path} ne null`)
  }
}

/**
 * Path class for string properties.
 *
 * @since 1.0.0
 * @category paths
 */
export class StringPath extends BasePath {
  eq(value: string): FilterExpression {
    return new FilterExpression(`${this.path} eq ${this.format(value)}`)
  }

  ne(value: string): FilterExpression {
    return new FilterExpression(`${this.path} ne ${this.format(value)}`)
  }

  contains(value: string): FilterExpression {
    return new FilterExpression(
      this.options?.version === "V2"
        ? `substringof(${this.literal(value)},${this.path})`
        : `contains(${this.path},${this.literal(value)})`
    )
  }

  startsWith(value: string): FilterExpression {
    return new FilterExpression(`startswith(${this.path},${this.literal(value)})`)
  }

  endsWith(value: string): FilterExpression {
    return new FilterExpression(`endswith(${this.path},${this.literal(value)})`)
  }

  toLower(): StringPath {
    return new StringPath(
      `tolower(${this.path})`,
      this.options ? { ...this.options, edmType: "Edm.String" } : undefined
    )
  }

  toUpper(): StringPath {
    return new StringPath(
      `toupper(${this.path})`,
      this.options ? { ...this.options, edmType: "Edm.String" } : undefined
    )
  }

  trim(): StringPath {
    return new StringPath(`trim(${this.path})`, this.options ? { ...this.options, edmType: "Edm.String" } : undefined)
  }

  /**
   * Ascending order expression.
   */
  asc(): string {
    return `${this.path} asc`
  }

  /**
   * Descending order expression.
   */
  desc(): string {
    return `${this.path} desc`
  }

  private literal(value: string): string {
    return `'${escapeString(value)}'`
  }
}

/**
 * Path class for numeric properties.
 *
 * @since 1.0.0
 * @category paths
 */
export class NumberPath extends BasePath {
  eq(value: number): FilterExpression {
    return new FilterExpression(`${this.path} eq ${this.format(value)}`)
  }

  ne(value: number): FilterExpression {
    return new FilterExpression(`${this.path} ne ${this.format(value)}`)
  }

  gt(value: number): FilterExpression {
    return new FilterExpression(`${this.path} gt ${this.format(value)}`)
  }

  ge(value: number): FilterExpression {
    return new FilterExpression(`${this.path} ge ${this.format(value)}`)
  }

  lt(value: number): FilterExpression {
    return new FilterExpression(`${this.path} lt ${this.format(value)}`)
  }

  le(value: number): FilterExpression {
    return new FilterExpression(`${this.path} le ${this.format(value)}`)
  }

  /**
   * Ascending order expression.
   */
  asc(): string {
    return `${this.path} asc`
  }

  /**
   * Descending order expression.
   */
  desc(): string {
    return `${this.path} desc`
  }
}

/**
 * Path class for boolean properties.
 *
 * @since 1.0.0
 * @category paths
 */
export class BooleanPath extends BasePath {
  eq(value: boolean): FilterExpression {
    return new FilterExpression(`${this.path} eq ${this.format(value)}`)
  }

  ne(value: boolean): FilterExpression {
    return new FilterExpression(`${this.path} ne ${this.format(value)}`)
  }

  isTrue(): FilterExpression {
    return this.eq(true)
  }

  isFalse(): FilterExpression {
    return this.eq(false)
  }
}

/**
 * Supported date/time value types for filtering.
 *
 * @since 1.0.0
 * @category types
 */
export type DateTimeValue = Date | DateTime.DateTime

/**
 * Path class for Date/DateTime properties.
 *
 * Supports both JavaScript Date and Effect DateTime types (DateTime.Utc, DateTime.Zoned).
 *
 * @since 1.0.0
 * @category paths
 */
export class DateTimePath extends BasePath {
  eq(value: DateTimeValue): FilterExpression {
    return new FilterExpression(`${this.path} eq ${this.format(value)}`)
  }

  ne(value: DateTimeValue): FilterExpression {
    return new FilterExpression(`${this.path} ne ${this.format(value)}`)
  }

  gt(value: DateTimeValue): FilterExpression {
    return new FilterExpression(`${this.path} gt ${this.format(value)}`)
  }

  ge(value: DateTimeValue): FilterExpression {
    return new FilterExpression(`${this.path} ge ${this.format(value)}`)
  }

  lt(value: DateTimeValue): FilterExpression {
    return new FilterExpression(`${this.path} lt ${this.format(value)}`)
  }

  le(value: DateTimeValue): FilterExpression {
    return new FilterExpression(`${this.path} le ${this.format(value)}`)
  }

  /**
   * Get the year component.
   */
  year(): NumberPath {
    return new NumberPath(`year(${this.path})`, this.options ? { ...this.options, edmType: "Edm.Int32" } : undefined)
  }

  /**
   * Get the month component.
   */
  month(): NumberPath {
    return new NumberPath(`month(${this.path})`, this.options ? { ...this.options, edmType: "Edm.Int32" } : undefined)
  }

  /**
   * Get the day component.
   */
  day(): NumberPath {
    return new NumberPath(`day(${this.path})`, this.options ? { ...this.options, edmType: "Edm.Int32" } : undefined)
  }

  /**
   * Ascending order expression.
   */
  asc(): string {
    return `${this.path} asc`
  }

  /**
   * Descending order expression.
   */
  desc(): string {
    return `${this.path} desc`
  }
}

/**
 * Path class for Duration properties.
 *
 * Supports Effect Duration type for OData V2 Edm.Time fields.
 *
 * @since 1.0.0
 * @category paths
 */
export class DurationPath extends BasePath {
  eq(value: Duration.Duration): FilterExpression {
    return new FilterExpression(`${this.path} eq ${this.format(value)}`)
  }

  ne(value: Duration.Duration): FilterExpression {
    return new FilterExpression(`${this.path} ne ${this.format(value)}`)
  }

  gt(value: Duration.Duration): FilterExpression {
    return new FilterExpression(`${this.path} gt ${this.format(value)}`)
  }

  ge(value: Duration.Duration): FilterExpression {
    return new FilterExpression(`${this.path} ge ${this.format(value)}`)
  }

  lt(value: Duration.Duration): FilterExpression {
    return new FilterExpression(`${this.path} lt ${this.format(value)}`)
  }

  le(value: Duration.Duration): FilterExpression {
    return new FilterExpression(`${this.path} le ${this.format(value)}`)
  }

  /**
   * Ascending order expression.
   */
  asc(): string {
    return `${this.path} asc`
  }

  /**
   * Descending order expression.
   */
  desc(): string {
    return `${this.path} desc`
  }
}

/**
 * Path class for Int64 properties.
 *
 * Supports OData Int64 type which wraps BigDecimal for precision.
 *
 * @since 1.0.0
 * @category paths
 */
export class Int64Path extends BasePath {
  eq(value: Int64): FilterExpression {
    return new FilterExpression(`${this.path} eq ${this.format(value)}`)
  }

  ne(value: Int64): FilterExpression {
    return new FilterExpression(`${this.path} ne ${this.format(value)}`)
  }

  gt(value: Int64): FilterExpression {
    return new FilterExpression(`${this.path} gt ${this.format(value)}`)
  }

  ge(value: Int64): FilterExpression {
    return new FilterExpression(`${this.path} ge ${this.format(value)}`)
  }

  lt(value: Int64): FilterExpression {
    return new FilterExpression(`${this.path} lt ${this.format(value)}`)
  }

  le(value: Int64): FilterExpression {
    return new FilterExpression(`${this.path} le ${this.format(value)}`)
  }

  /**
   * Ascending order expression.
   */
  asc(): string {
    return `${this.path} asc`
  }

  /**
   * Descending order expression.
   */
  desc(): string {
    return `${this.path} desc`
  }
}

/**
 * Path class for BigDecimal (Decimal) properties.
 *
 * Supports Effect BigDecimal type for OData Edm.Decimal fields.
 *
 * @since 1.0.0
 * @category paths
 */
export class BigDecimalPath extends BasePath {
  eq(value: BigDecimal.BigDecimal): FilterExpression {
    return new FilterExpression(`${this.path} eq ${this.format(value)}`)
  }

  ne(value: BigDecimal.BigDecimal): FilterExpression {
    return new FilterExpression(`${this.path} ne ${this.format(value)}`)
  }

  gt(value: BigDecimal.BigDecimal): FilterExpression {
    return new FilterExpression(`${this.path} gt ${this.format(value)}`)
  }

  ge(value: BigDecimal.BigDecimal): FilterExpression {
    return new FilterExpression(`${this.path} ge ${this.format(value)}`)
  }

  lt(value: BigDecimal.BigDecimal): FilterExpression {
    return new FilterExpression(`${this.path} lt ${this.format(value)}`)
  }

  le(value: BigDecimal.BigDecimal): FilterExpression {
    return new FilterExpression(`${this.path} le ${this.format(value)}`)
  }

  /**
   * Ascending order expression.
   */
  asc(): string {
    return `${this.path} asc`
  }

  /**
   * Descending order expression.
   */
  desc(): string {
    return `${this.path} desc`
  }
}

/**
 * Path class for nested entity properties.
 *
 * @since 1.0.0
 * @category paths
 */
export class EntityPath<Q> extends BasePath {
  constructor(
    path: string,
    readonly getEntity: () => Q,
    options?: LiteralOptions
  ) {
    super(path, options)
  }
}

/**
 * Path class for collection properties (supports any/all lambdas).
 *
 * @since 1.0.0
 * @category paths
 */
export class CollectionPath<Q> extends BasePath {
  constructor(
    path: string,
    readonly getEntity: () => Q,
    options?: LiteralOptions,
    private readonly lambdaDepth = 0
  ) {
    super(path, options)
  }

  /** Returns true if any item matches the filter. */
  any(fn: (q: Q) => FilterExpression): FilterExpression {
    return this.lambda("any", fn)
  }

  /** Returns true if every item matches the filter. */
  all(fn: (q: Q) => FilterExpression): FilterExpression {
    return this.lambda("all", fn)
  }

  private lambda(operator: "any" | "all", fn: (q: Q) => FilterExpression): FilterExpression {
    if (this.options?.version === "V2") throw new InvalidQueryError({ message: "Lambda queries require OData V4" })
    const alias = this.lambdaDepth === 0 ? "a" : `a${this.lambdaDepth}`
    const entity = prefixQueryPaths(this.getEntity(), alias, this.lambdaDepth + 1)
    return new FilterExpression(`${this.path}/${operator}(${alias}:${fn(entity).expression})`)
  }
}

const prefixQueryPaths = <Q>(entity: Q, prefix: string, depth: number): Q => {
  return Object.fromEntries(
    Object.entries(entity as object).map(([key, value]) => {
      if (!(value instanceof BasePath)) return [key, value]
      const path = `${prefix}/${value.path}`
      if (value instanceof CollectionPath) {
        return [key, new CollectionPath(path, value.getEntity, value.options, depth)]
      }
      if (value instanceof EntityPath) {
        return [key, new EntityPath(path, () => prefixQueryPaths(value.getEntity(), path, depth), value.options)]
      }
      // Preserve scalar subclasses and metadata without a closed list of path types.
      return [key, Object.assign(Object.create(Object.getPrototypeOf(value)), value, { path })]
    })
  ) as Q
}

// ============================================================================
// Query Paths Type - Derived from Schema
// ============================================================================

/**
 * Maps a schema field type to the appropriate path type.
 *
 * @since 1.0.0
 * @category types
 */
export type FieldToPath<T> = T extends string ? StringPath
  : T extends number ? NumberPath
  : T extends boolean ? BooleanPath
  : T extends Date ? DateTimePath
  : T extends DateTime.DateTime ? DateTimePath // Effect DateTime.Utc and DateTime.Zoned
  : T extends Duration.Duration ? DurationPath // Effect Duration
  : T extends Int64 ? Int64Path // OData Int64
  : T extends BigDecimal.BigDecimal ? BigDecimalPath // Effect BigDecimal (OData Decimal)
  : T extends ReadonlyArray<infer U> ? U extends object ? CollectionPath<QueryPaths<U>>
    : StringPath // Arrays of primitives use StringPath for filter operations
  : T extends object ? EntityPath<QueryPaths<T>>
  : StringPath // Unknown types use StringPath

/**
 * Creates query paths type from a schema type.
 *
 * @since 1.0.0
 * @category types
 */
export type QueryPaths<T> = {
  readonly [K in keyof T as T[K] extends (...args: Array<unknown>) => unknown ? never : K]: FieldToPath<T[K]>
}

/**
 * Extracts property keys that can be selected (non-navigation properties).
 *
 * @since 1.0.0
 * @category types
 */
export type SelectableKeys<T> = {
  [K in keyof T]: T[K] extends ReadonlyArray<unknown> ? never
    : T[K] extends object ? T[K] extends Date ? K
      : never
    : K
}[keyof T]

/**
 * Extracts property keys that can be expanded (navigation properties).
 *
 * @since 1.0.0
 * @category types
 */
export type ExpandableKeys<T> = {
  [K in keyof T]: NonNullable<T[K]> extends ReadonlyArray<unknown> ? K
    : NonNullable<T[K]> extends object ? NonNullable<T[K]> extends Date ? never
      : K
    : never
}[keyof T]

/**
 * Extracts the model type behind an expanded navigation property.
 *
 * @since 1.0.0
 * @category types
 */
export type ExpandedNavigationValue<T, K extends keyof T> = NonNullable<T[K]> extends ReadonlyArray<infer U> ? U
  : NonNullable<T[K]>

/**
 * Extracts the generated query-path model behind an EntityPath or CollectionPath.
 *
 * @since 1.0.0
 * @category types
 */
export type NavigationQueryPaths<Q, K extends keyof Q> = Q[K] extends EntityPath<infer N> ? N
  : Q[K] extends CollectionPath<infer N> ? N
  : never

/**
 * Query paths used by a nested expand builder.
 *
 * @since 1.0.0
 * @category types
 */
export type ExpandedNavigationQueryPaths<T, Q, K extends keyof T & keyof Q> =
  & NavigationQueryPaths<Q, K>
  & QueryPaths<ExpandedNavigationValue<T, K>>

/**
 * Callback used to configure query options for an expanded navigation property.
 *
 * @since 1.0.0
 * @category types
 */
export type ExpandingBuilderFn<T, Q extends QueryPaths<T>> = (
  builder: QueryBuilder<T, Q>,
  q: Q
) => void | BuiltQuery | QueryBuilder<T, Q>

/**
 * Filter input accepted by QueryBuilder.filter.
 *
 * @since 1.0.0
 * @category types
 */
export type FilterInput<Q> =
  | FilterExpression
  | ReadonlyArray<FilterExpression>
  | ((q: Q) => FilterExpression | ReadonlyArray<FilterExpression>)

/**
 * Order input accepted by QueryBuilder.orderBy.
 *
 * @since 1.0.0
 * @category types
 */
export type OrderByInput<Q> =
  | string
  | ReadonlyArray<string>
  | ((q: Q) => string | ReadonlyArray<string>)

// ============================================================================
// Query Builder
// ============================================================================

/**
 * Query options produced by `QueryBuilder.build()`.
 *
 * @since 1.0.0
 * @category models
 */
export interface BuiltQuery {
  readonly $filter?: string
  readonly $select?: string
  readonly $expand?: string
  readonly $orderby?: string
  readonly $top?: number
  readonly $skip?: number
}

interface QueryState {
  readonly filters: ReadonlyArray<FilterExpression>
  readonly selects: ReadonlyArray<string>
  readonly expands: ReadonlyArray<string>
  readonly orderBy: ReadonlyArray<string>
  readonly top?: number | undefined
  readonly skip?: number | undefined
}

const emptyState: QueryState = { filters: [], selects: [], expands: [], orderBy: [] }

/**
 * Type-safe OData query builder.
 *
 * The builder is immutable: every method returns a new builder, so a base
 * query can be reused safely.
 *
 * @example
 * ```ts
 * const base = productQuery().filter((q) => q.discontinued.isFalse())
 * const cheap = base.filter((q) => q.price.lt(10)).build()
 * const all = base.build() // unaffected by the line above
 * ```
 *
 * @since 1.0.0
 * @category builders
 */
export class QueryBuilder<T, Q extends QueryPaths<T>> {
  constructor(readonly paths: Q, private readonly state: QueryState = emptyState) {}

  private with(patch: Partial<QueryState>): QueryBuilder<T, Q> {
    return new QueryBuilder<T, Q>(this.paths, { ...this.state, ...patch })
  }

  private getODataPath(prop: string): string {
    const path = (this.paths as Record<string, unknown>)[prop]
    return path instanceof BasePath ? path.path : prop
  }

  private getNavigationPath(prop: string): EntityPath<unknown> | CollectionPath<unknown> {
    const path = (this.paths as Record<string, unknown>)[prop]
    if (path instanceof EntityPath || path instanceof CollectionPath) return path
    throw new InvalidQueryError({
      message: `Cannot build expanded query options for non-navigation property "${prop}"`
    })
  }

  private formatExpandedPath(path: string, query: BuiltQuery): string {
    const options: Array<string> = []
    if (query.$select) options.push(`$select=${query.$select}`)
    if (query.$expand) options.push(`$expand=${query.$expand}`)
    if (query.$filter) options.push(`$filter=${query.$filter}`)
    if (query.$orderby) options.push(`$orderby=${query.$orderby}`)
    if (query.$top !== undefined) options.push(`$top=${query.$top}`)
    if (query.$skip !== undefined) options.push(`$skip=${query.$skip}`)
    return options.length > 0 ? `${path}(${options.join(";")})` : path
  }

  /**
   * Add a filter expression. Multiple filters are combined with `and`.
   */
  filter(input: FilterInput<Q>): QueryBuilder<T, Q> {
    const result = typeof input === "function" ? input(this.paths) : input
    const added: ReadonlyArray<FilterExpression> = Array.isArray(result) ? result : [result as FilterExpression]
    return this.with({ filters: [...this.state.filters, ...added] })
  }

  /**
   * Select specific properties.
   */
  select(...props: Array<SelectableKeys<T> & string>): QueryBuilder<T, Q> {
    return this.with({ selects: [...this.state.selects, ...props.map((prop) => this.getODataPath(prop))] })
  }

  /**
   * Expand navigation properties.
   */
  expand(...props: Array<ExpandableKeys<T> & string>): QueryBuilder<T, Q> {
    return this.with({ expands: [...this.state.expands, ...props.map((prop) => this.getODataPath(prop))] })
  }

  /**
   * Expand a navigation property and configure query options for the expanded model (OData V4).
   */
  expanding<K extends ExpandableKeys<T> & keyof Q & string>(
    prop: K,
    fn?: ExpandingBuilderFn<
      ExpandedNavigationValue<T, K>,
      ExpandedNavigationQueryPaths<T, Q, K>
    >
  ): QueryBuilder<T, Q> {
    const path = this.getNavigationPath(prop)
    const targetPaths = path.getEntity() as ExpandedNavigationQueryPaths<T, Q, K>
    const builder = new QueryBuilder<
      ExpandedNavigationValue<T, K>,
      ExpandedNavigationQueryPaths<T, Q, K>
    >(targetPaths)

    const result = fn?.(builder, targetPaths)
    const builtQuery = result instanceof QueryBuilder
      ? result.build()
      : result && typeof result === "object"
      ? result as BuiltQuery
      : builder.build()

    if (path.options?.version === "V2" && Object.keys(builtQuery).length > 0) {
      throw new InvalidQueryError({ message: "Nested expand query options require OData V4" })
    }
    return this.with({ expands: [...this.state.expands, this.formatExpandedPath(path.path, builtQuery)] })
  }

  /**
   * Add ordering.
   */
  orderBy(input: OrderByInput<Q>): QueryBuilder<T, Q> {
    const result = typeof input === "function" ? input(this.paths) : input
    const added: ReadonlyArray<string> = Array.isArray(result) ? result : [result as string]
    return this.with({ orderBy: [...this.state.orderBy, ...added] })
  }

  /**
   * Limit the number of results.
   */
  top(count: number): QueryBuilder<T, Q> {
    return this.with({ top: count })
  }

  /**
   * Skip a number of results.
   */
  skip(count: number): QueryBuilder<T, Q> {
    return this.with({ skip: count })
  }

  /**
   * Build the query options.
   */
  build(): BuiltQuery {
    const { expands, filters, orderBy, selects, skip, top } = this.state
    return {
      ...(filters.length > 0
        ? {
          $filter: filters.map((f) => filters.length > 1 ? `(${f.expression})` : f.expression).join(" and ")
        }
        : {}),
      ...(selects.length > 0 ? { $select: selects.join(",") } : {}),
      ...(expands.length > 0 ? { $expand: expands.join(",") } : {}),
      ...(orderBy.length > 0 ? { $orderby: orderBy.join(",") } : {}),
      ...(top !== undefined ? { $top: top } : {}),
      ...(skip !== undefined ? { $skip: skip } : {})
    }
  }
}

// ============================================================================
// Query Paths Factory
// ============================================================================

/**
 * Scalar field kinds accepted by `createQueryPaths`.
 *
 * @since 1.4.0
 * @category models
 */
export type QueryFieldKind = "string" | "number" | "boolean" | "date"

/**
 * Creates query paths for scalar fields of an entity type.
 *
 * Navigation properties need a nested path definition (`EntityPath` /
 * `CollectionPath` with a `getEntity` callback) and cannot be created here;
 * the code generator produces them for you.
 *
 * @since 1.0.0
 * @category constructors
 */
export const createQueryPaths = <T>(
  fields: { readonly [K in keyof T]?: QueryFieldKind },
  options?: LiteralOptions
): QueryPaths<T> => {
  const paths: Record<string, BasePath> = {}
  for (const [key, kind] of Object.entries(fields)) {
    switch (kind) {
      case "string":
        paths[key] = new StringPath(key, options)
        break
      case "number":
        paths[key] = new NumberPath(key, options)
        break
      case "boolean":
        paths[key] = new BooleanPath(key, options)
        break
      case "date":
        paths[key] = new DateTimePath(key, options)
        break
    }
  }
  return paths as unknown as QueryPaths<T>
}

/**
 * Creates a new query builder for an entity type.
 *
 * @since 1.0.0
 * @category constructors
 */
export const createQueryBuilder = <T, Q extends QueryPaths<T>>(
  paths: Q
): QueryBuilder<T, Q> => new QueryBuilder(paths)
