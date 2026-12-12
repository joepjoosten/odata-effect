/**
 * Configuration for code generation including name overrides.
 *
 * @since 1.0.0
 */

/**
 * Generator options for code generation.
 *
 * @since 1.0.0
 * @category config
 */
export interface GeneratorOptions {
  /**
   * Add .js extensions to relative imports for ESM compatibility.
   * Required for moduleResolution: node16/nodenext.
   * @default false
   */
  readonly esmExtensions?: boolean

  /**
   * Naming overrides for customizing generated type and property names.
   */
  readonly overrides?: NamingOverrides

  /**
   * Opt-in naming conventions. Defaults keep the established generated names.
   */
  readonly naming?: NamingOptions
}

/**
 * Opt-in naming conventions for generated identifiers.
 *
 * Both options change generated names and are therefore off by default.
 *
 * @since 1.4.0
 * @category config
 */
export interface NamingOptions {
  /**
   * Treat runs of capitals as one word when camel-casing properties, parameters
   * and operation names: `ID` → `id`, `ProductID` → `productId`,
   * `HTTPServer` → `httpServer`. The default lower-cases only the first
   * character (`ID` → `iD`, `ProductID` → `productID`).
   * @default false
   */
  readonly acronymAwareCamelCase?: boolean | undefined

  /**
   * Singularise entity set names for service names with English rules that
   * keep words such as `Status`, `Address` or `Analysis` intact
   * (`Statuses` → `StatusService`). The default only strips simple plural
   * endings (`Status` → `StatuService`).
   * @default false
   */
  readonly smartSingularize?: boolean | undefined
}

/**
 * Override configuration for property names.
 * Maps OData property names to TypeScript property names.
 *
 * @example
 * ```ts
 * const overrides: PropertyOverrides = {
 *   "ID": "id",     // OData "ID" -> TypeScript "id" (instead of "iD")
 *   "SKU": "sku"    // OData "SKU" -> TypeScript "sku"
 * }
 * ```
 *
 * @since 1.0.0
 * @category config
 */
export type PropertyOverrides = Record<string, string>

/**
 * Override configuration for a single entity or complex type.
 *
 * @since 1.0.0
 * @category config
 */
export interface TypeOverrides {
  /**
   * Override the TypeScript class name for this type.
   * If not specified, uses the default camelCase conversion.
   */
  readonly name?: string

  /**
   * Override individual property names.
   * Maps OData property names to TypeScript property names.
   */
  readonly properties?: PropertyOverrides
}

/**
 * Override configuration for an operation (Function/Action/FunctionImport).
 *
 * @since 1.0.0
 * @category config
 */
export interface OperationOverrides {
  /**
   * Override the TypeScript function name for this operation.
   * If not specified, uses the default camelCase conversion.
   */
  readonly name?: string

  /**
   * Override individual parameter names.
   * Maps OData parameter names to TypeScript parameter names.
   */
  readonly parameters?: PropertyOverrides
}

/**
 * Override configuration for naming conversions.
 *
 * @since 1.0.0
 * @category config
 */
export interface NamingOverrides {
  /**
   * Override configurations for entity types.
   * Keys are OData entity type names.
   */
  readonly entities?: Record<string, TypeOverrides>

  /**
   * Override configurations for complex types.
   * Keys are OData complex type names.
   */
  readonly complexTypes?: Record<string, TypeOverrides>

  /**
   * Override configurations for operations (Functions/Actions/FunctionImports).
   * Keys are OData operation names.
   */
  readonly operations?: Record<string, OperationOverrides>

  /**
   * Global property name overrides applied to all types.
   * Type-specific overrides take precedence over global overrides.
   */
  readonly properties?: PropertyOverrides
}

/**
 * Get the overridden property name or undefined if no override exists.
 *
 * @since 1.0.0
 * @category naming
 */
export const getPropertyOverride = (
  overrides: NamingOverrides | undefined,
  typeName: string,
  typeKind: "entity" | "complex",
  odataPropertyName: string
): string | undefined => {
  if (!overrides) return undefined

  // Check type-specific overrides first
  const typeOverrides = typeKind === "entity"
    ? overrides.entities?.[typeName]
    : overrides.complexTypes?.[typeName]

  if (typeOverrides?.properties?.[odataPropertyName]) {
    return typeOverrides.properties[odataPropertyName]
  }

  // Check global property overrides
  if (overrides.properties?.[odataPropertyName]) {
    return overrides.properties[odataPropertyName]
  }

  return undefined
}

/**
 * Get the overridden type name or undefined if no override exists.
 *
 * @since 1.0.0
 * @category naming
 */
export const getTypeOverride = (
  overrides: NamingOverrides | undefined,
  typeName: string,
  typeKind: "entity" | "complex"
): string | undefined => {
  if (!overrides) return undefined

  const typeOverrides = typeKind === "entity"
    ? overrides.entities?.[typeName]
    : overrides.complexTypes?.[typeName]

  return typeOverrides?.name
}

/**
 * Get the overridden operation name or undefined if no override exists.
 *
 * @since 1.0.0
 * @category naming
 */
export const getOperationOverride = (
  overrides: NamingOverrides | undefined,
  operationName: string
): string | undefined => {
  if (!overrides) return undefined
  return overrides.operations?.[operationName]?.name
}

/**
 * Get the overridden operation parameter name or undefined if no override exists.
 *
 * @since 1.0.0
 * @category naming
 */
export const getOperationParameterOverride = (
  overrides: NamingOverrides | undefined,
  operationName: string,
  parameterName: string
): string | undefined => {
  if (!overrides) return undefined

  // Check operation-specific parameter overrides
  const opOverride = overrides.operations?.[operationName]?.parameters?.[parameterName]
  if (opOverride) return opOverride

  // Fall back to global property overrides
  return overrides.properties?.[parameterName]
}
