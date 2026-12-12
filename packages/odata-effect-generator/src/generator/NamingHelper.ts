/**
 * Naming utilities for code generation.
 *
 * @since 1.0.0
 */
import {
  getOperationOverride,
  getOperationParameterOverride,
  getPropertyOverride,
  getTypeOverride,
  type NamingOverrides
} from "../model/GeneratorConfig.js"

/**
 * Convert a string to PascalCase.
 *
 * @example
 * toPascalCase("hello_world") // "HelloWorld"
 * toPascalCase("helloWorld") // "HelloWorld"
 *
 * @since 1.0.0
 * @category naming
 */
export const toPascalCase = (str: string): string => {
  return str
    .replace(/[-_](.)/g, (_, char) => char.toUpperCase())
    .replace(/^(.)/, (char) => char.toUpperCase())
}

/**
 * Convert a string to camelCase.
 *
 * @example
 * toCamelCase("HelloWorld") // "helloWorld"
 * toCamelCase("hello_world") // "helloWorld"
 *
 * @since 1.0.0
 * @category naming
 */
export const toCamelCase = (str: string): string => {
  const pascal = toPascalCase(str)
  return pascal.charAt(0).toLowerCase() + pascal.slice(1)
}

/**
 * Convert a string to camelCase, treating runs of capitals as one word.
 *
 * @example
 * toAcronymAwareCamelCase("ID") // "id"
 * toAcronymAwareCamelCase("ProductID") // "productId"
 * toAcronymAwareCamelCase("HTTPServer") // "httpServer"
 * toAcronymAwareCamelCase("product_ID") // "productId"
 *
 * @since 1.4.0
 * @category naming
 */
export const toAcronymAwareCamelCase = (str: string): string => {
  const words = str.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[0-9]+/g) ?? []
  if (words.length === 0) return str
  const result = words.map((word, index) => {
    const lower = word.toLowerCase()
    return index === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1)
  }).join("")
  return str.startsWith("_") ? `_${result}` : result
}

/**
 * Whether a string is a syntactically valid JavaScript identifier name
 * (reserved words are not checked).
 *
 * @since 1.4.0
 * @category naming
 */
export const isIdentifierName = (str: string): boolean => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(str)

/**
 * Format an object key, quoting it when it is not a plain identifier name.
 *
 * @since 1.4.0
 * @category naming
 */
export const formatObjectKey = (key: string): string => isIdentifierName(key) ? key : JSON.stringify(key)

/** Prefix an underscore when case conversion produced a leading digit (`_1Thing` → `1Thing`). */
const ensureIdentifierStart = (str: string): string => /^[0-9]/.test(str) ? `_${str}` : str

/**
 * Ensure a string is a valid TypeScript identifier.
 * Prefixes with underscore if it starts with a number.
 *
 * @since 1.0.0
 * @category naming
 */
export const toValidIdentifier = (str: string): string => {
  // If starts with a number, prefix with underscore
  if (/^[0-9]/.test(str)) {
    return `_${str}`
  }
  // Replace invalid characters with underscores
  return str.replace(/[^a-zA-Z0-9_$]/g, "_")
}

/**
 * Get the TypeScript property name for an OData property.
 *
 * @since 1.0.0
 * @category naming
 */
export const getPropertyName = (odataName: string, options?: { readonly acronymAware?: boolean }): string =>
  ensureIdentifierStart(
    options?.acronymAware
      ? toAcronymAwareCamelCase(toValidIdentifier(odataName))
      : toCamelCase(toValidIdentifier(odataName))
  )

/**
 * Get the TypeScript class name for an OData entity or complex type.
 *
 * @since 1.0.0
 * @category naming
 */
export const getClassName = (odataName: string): string =>
  ensureIdentifierStart(toPascalCase(toValidIdentifier(odataName)))

const IRREGULAR_PLURALS: Record<string, string> = { People: "Person", Children: "Child", Men: "Man", Women: "Woman" }

/**
 * Singularise an entity set name.
 *
 * The default rules only strip simple plural endings and are kept for
 * compatibility. `smart` keeps singular words ending in `ss`, `us` or `is`
 * intact and handles a few irregular plurals.
 *
 * @since 1.4.0
 * @category naming
 */
export const singularize = (name: string, smart = false): string => {
  if (smart) {
    for (const [plural, singular] of Object.entries(IRREGULAR_PLURALS)) {
      if (name.endsWith(plural)) return name.slice(0, -plural.length) + singular
    }
    if (name.endsWith("ies")) return name.slice(0, -3) + "y"
    if (/(?:ss|sh|ch|x|z|us)es$/.test(name)) return name.slice(0, -2)
    if (/(?:ss|us|is)$/.test(name)) return name
    return name.endsWith("s") ? name.slice(0, -1) : name
  }
  if (name.endsWith("ies")) {
    // "Categories" -> "Category"
    return name.slice(0, -3) + "y"
  }
  if (
    name.endsWith("xes") || name.endsWith("ches") ||
    name.endsWith("shes") || name.endsWith("sses") ||
    name.endsWith("zes")
  ) {
    // "Boxes" -> "Box", "Beaches" -> "Beach", etc.
    return name.slice(0, -2)
  }
  if (name.endsWith("s") && !name.endsWith("ss")) {
    // "Products" -> "Product", "Airlines" -> "Airline"
    return name.slice(0, -1)
  }
  return name
}

/**
 * Get the service class name for an entity set.
 *
 * @example
 * getServiceClassName("Products") // "ProductService"
 *
 * @since 1.0.0
 * @category naming
 */
export const getServiceClassName = (entitySetName: string, options?: { readonly smart?: boolean }): string =>
  `${toPascalCase(singularize(entitySetName, options?.smart))}Service`

/**
 * Get the query paths interface name for a type.
 *
 * @example
 * getQueryInterfaceName("Product") // "QProduct"
 *
 * @since 1.0.0
 * @category naming
 */
export const getQueryInterfaceName = (typeName: string): string => {
  return `Q${toPascalCase(typeName)}`
}

/**
 * Get the query paths instance name for a type.
 *
 * @example
 * getQueryInstanceName("Product") // "qProduct"
 *
 * @since 1.0.0
 * @category naming
 */
export const getQueryInstanceName = (typeName: string): string => {
  return `q${toPascalCase(typeName)}`
}

/**
 * Get the query builder factory function name for a type.
 *
 * @example
 * getQueryFactoryName("Product") // "productQuery"
 *
 * @since 1.0.0
 * @category naming
 */
export const getQueryFactoryName = (typeName: string): string => {
  return `${toCamelCase(typeName)}Query`
}

/**
 * Get the editable type name for an entity type.
 *
 * @example
 * getEditableTypeName("Product") // "EditableProduct"
 *
 * @since 1.0.0
 * @category naming
 */
export const getEditableTypeName = (typeName: string): string => {
  return `Editable${toPascalCase(typeName)}`
}

/**
 * Get the partial editable schema name for an entity type.
 *
 * @example
 * getPartialEditableTypeName("Product") // "PartialEditableProduct"
 *
 * @since 1.0.0
 * @category naming
 */
export const getPartialEditableTypeName = (typeName: string): string => {
  return `Partial${getEditableTypeName(typeName)}`
}

/**
 * Get the ID type name for an entity type.
 *
 * @example
 * getIdTypeName("Product") // "ProductId"
 *
 * @since 1.0.0
 * @category naming
 */
export const getIdTypeName = (typeName: string): string => {
  return `${toPascalCase(typeName)}Id`
}

// ============================================================================
// Override-aware naming functions
// ============================================================================

/**
 * Get the TypeScript property name for an OData property, with override support.
 *
 * @param odataName - The original OData property name
 * @param typeName - The OData type name this property belongs to
 * @param typeKind - Whether the type is an entity or complex type
 * @param overrides - Optional naming overrides configuration
 * @returns The TypeScript property name
 *
 * @since 1.0.0
 * @category naming
 */
export const getPropertyNameWithOverrides = (
  odataName: string,
  typeName: string,
  typeKind: "entity" | "complex",
  overrides?: NamingOverrides,
  options?: { readonly acronymAware?: boolean }
): string => {
  // Check for override first
  const override = getPropertyOverride(overrides, typeName, typeKind, odataName)
  if (override) {
    return override
  }

  // Fall back to default camelCase conversion
  return getPropertyName(odataName, options)
}

/**
 * Get the TypeScript class name for an OData type, with override support.
 *
 * @param odataName - The original OData type name
 * @param typeKind - Whether the type is an entity or complex type
 * @param overrides - Optional naming overrides configuration
 * @returns The TypeScript class name
 *
 * @since 1.0.0
 * @category naming
 */
export const getClassNameWithOverrides = (
  odataName: string,
  typeKind: "entity" | "complex",
  overrides?: NamingOverrides
): string => {
  // Check for override first
  const override = getTypeOverride(overrides, odataName, typeKind)
  if (override) {
    return override
  }

  // Fall back to default PascalCase conversion
  return getClassName(odataName)
}

/**
 * Get the TypeScript function name for an OData operation, with override support.
 *
 * @param odataName - The original OData operation name
 * @param overrides - Optional naming overrides configuration
 * @returns The TypeScript function name (camelCase)
 *
 * @since 1.0.0
 * @category naming
 */
export const getOperationNameWithOverrides = (
  odataName: string,
  overrides?: NamingOverrides,
  options?: { readonly acronymAware?: boolean }
): string => {
  // Check for override first
  const override = getOperationOverride(overrides, odataName)
  if (override) {
    return override
  }

  // Fall back to default camelCase conversion
  return getPropertyName(odataName, options)
}

/**
 * Get the TypeScript parameter name for an OData operation parameter, with override support.
 *
 * @param odataParamName - The original OData parameter name
 * @param odataOperationName - The OData operation this parameter belongs to
 * @param overrides - Optional naming overrides configuration
 * @returns The TypeScript parameter name (camelCase)
 *
 * @since 1.0.0
 * @category naming
 */
export const getOperationParameterNameWithOverrides = (
  odataParamName: string,
  odataOperationName: string,
  overrides?: NamingOverrides,
  options?: { readonly acronymAware?: boolean }
): string => {
  // Check for override first
  const override = getOperationParameterOverride(overrides, odataOperationName, odataParamName)
  if (override) {
    return override
  }

  // Fall back to default camelCase conversion
  return getPropertyName(odataParamName, options)
}

// ============================================================================
// Import path utilities
// ============================================================================

/**
 * Format a relative import path, optionally adding .js extension for ESM compatibility.
 *
 * @param moduleName - The module name (e.g., "Models", "Services")
 * @param esmExtensions - Whether to add .js extension (default: true)
 * @returns The formatted import path (e.g., "./Models.js" or "./Models")
 *
 * @example
 * formatRelativeImport("Models", true)   // "./Models.js"
 * formatRelativeImport("Models", false)  // "./Models"
 *
 * @since 1.0.0
 * @category imports
 */
export const formatRelativeImport = (
  moduleName: string,
  esmExtensions: boolean = true
): string => {
  const ext = esmExtensions ? ".js" : ""
  return `./${moduleName}${ext}`
}
