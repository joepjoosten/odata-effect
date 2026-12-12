/**
 * Intermediate representation for OData metadata.
 * This is the central data model that digesters create and generators consume.
 *
 * All TypeScript identifiers in the model (`name` fields and the `names`
 * records) are final: the digester resolves them once so that they are valid,
 * unique and do not clash with names imported by generated modules. Generators
 * must use them verbatim instead of deriving names themselves.
 *
 * @since 1.0.0
 */
import type { ODataVersion } from "../parser/EdmxSchema.js"

// ============================================================================
// Data Model
// ============================================================================

/**
 * Central data model representing a parsed OData service.
 *
 * @since 1.0.0
 * @category model
 */
export interface DataModel {
  readonly version: ODataVersion
  readonly namespace: string
  readonly serviceName: string
  /** Keyed by fully qualified name. */
  readonly entityTypes: Map<string, EntityTypeModel>
  /** Keyed by fully qualified name. */
  readonly complexTypes: Map<string, ComplexTypeModel>
  /** Keyed by fully qualified name. */
  readonly enumTypes: Map<string, EnumTypeModel>
  /** Keyed by entity set name. */
  readonly entitySets: Map<string, EntitySetModel>
  /** Keyed by singleton name. */
  readonly singletons: Map<string, SingletonModel>
  /** Keyed by a unique operation id (overloads have distinct ids). */
  readonly operations: Map<string, OperationModel>
}

// ============================================================================
// Property Model
// ============================================================================

/**
 * Type mapping information for a property.
 *
 * @since 1.0.0
 * @category model
 */
export interface TypeMapping {
  readonly effectSchema: string
  readonly queryPath: string
  readonly tsType: string
}

/**
 * Represents a property of an entity or complex type.
 *
 * @since 1.0.0
 * @category model
 */
export interface PropertyModel {
  readonly odataName: string
  readonly name: string
  /** The declared type, as written in the metadata. */
  readonly odataType: string
  /**
   * The resolved element type: an `Edm.*` primitive (type definitions are
   * replaced by their underlying type) or the fully qualified name of an
   * enum, complex or entity type (aliases resolved).
   */
  readonly edmType: string
  readonly typeMapping: TypeMapping
  readonly isCollection: boolean
  /** For collections, whether the elements are nullable (the collection itself never is). */
  readonly isNullable: boolean
  readonly isKey: boolean
  readonly isCreatable?: boolean
  readonly isUpdatable?: boolean
}

// ============================================================================
// Navigation Property Model
// ============================================================================

/**
 * Represents a navigation property.
 *
 * @since 1.0.0
 * @category model
 */
export interface NavigationPropertyModel {
  readonly odataName: string
  readonly name: string
  /** Final TypeScript name of the target entity type. */
  readonly targetType: string
  /** Fully qualified name of the target entity type. */
  readonly targetFqName: string
  readonly isCollection: boolean
  readonly isNullable: boolean
  /** Path builder function navigating this property (entity types only). */
  readonly pathFunction?: string
}

// ============================================================================
// Type Models
// ============================================================================

/**
 * Generated identifiers derived from a structured type. Only identifiers that
 * are actually emitted are present.
 *
 * @since 1.4.0
 * @category model
 */
export interface StructuredTypeNames {
  readonly editable: string
  readonly queryInterface: string
  readonly queryInstance: string
  /** Entity types only. */
  readonly create?: string
  /** Entity types only. */
  readonly partialEditable?: string
  /** Entity types with keys only. */
  readonly id?: string
  /** Entity types with an entity set only. */
  readonly queryFactory?: string
}

/**
 * Identifiers used by the path builders module for an entity type.
 *
 * @since 1.4.0
 * @category model
 */
export interface EntityPathNames {
  /** Local alias of the model type inside the path builders module. */
  readonly model: string
  /** Typed key access function (entity types with keys). */
  readonly byKey?: string
  /** Type cast function (derived entity types). */
  readonly cast?: string
}

/**
 * Represents an entity type.
 *
 * @since 1.0.0
 * @category model
 */
export interface EntityTypeModel {
  readonly fqName: string
  readonly odataName: string
  readonly name: string
  readonly names: StructuredTypeNames
  readonly pathNames: EntityPathNames
  readonly keys: ReadonlyArray<PropertyModel>
  readonly properties: ReadonlyArray<PropertyModel>
  readonly navigationProperties: ReadonlyArray<NavigationPropertyModel>
  /** Fully qualified name of the base type. */
  readonly baseType?: string
}

/**
 * Represents a complex type.
 *
 * @since 1.0.0
 * @category model
 */
export interface ComplexTypeModel {
  readonly fqName: string
  readonly odataName: string
  readonly name: string
  readonly names: StructuredTypeNames
  readonly properties: ReadonlyArray<PropertyModel>
  readonly navigationProperties: ReadonlyArray<NavigationPropertyModel>
  /** Fully qualified name of the base type. */
  readonly baseType?: string
}

/**
 * Represents an enum member.
 *
 * @since 1.0.0
 * @category model
 */
export interface EnumMemberModel {
  readonly name: string
  readonly value: number
}

/**
 * Represents an enum type.
 *
 * @since 1.0.0
 * @category model
 */
export interface EnumTypeModel {
  readonly fqName: string
  readonly odataName: string
  readonly name: string
  readonly members: ReadonlyArray<EnumMemberModel>
  readonly isFlags: boolean
}

// ============================================================================
// Entity Set and Singleton Models
// ============================================================================

/**
 * Generated identifiers for an entity set's service module.
 *
 * @since 1.4.0
 * @category model
 */
export interface EntitySetNames {
  readonly service: string
  readonly getAll: string
  readonly getAllWithSchema: string
  readonly create: string
  /** Key-based functions (entity types with keys only). */
  readonly getById?: string
  readonly getByIdWithSchema?: string
  readonly update?: string
  readonly delete?: string
  /** Path builder root constant. */
  readonly pathRoot: string
}

/**
 * Represents an entity set in the entity container.
 *
 * @since 1.0.0
 * @category model
 */
export interface EntitySetModel {
  readonly name: string
  readonly entityTypeFqName: string
  readonly entityTypeName: string
  readonly names: EntitySetNames
}

/**
 * Generated identifiers for a singleton.
 *
 * @since 1.4.0
 * @category model
 */
export interface SingletonNames {
  readonly get: string
  readonly getWithSchema: string
  readonly update: string
  /** Path builder root constant. */
  readonly pathRoot: string
}

/**
 * Represents a singleton in the entity container.
 *
 * @since 1.0.0
 * @category model
 */
export interface SingletonModel {
  readonly name: string
  readonly typeFqName: string
  readonly typeName: string
  readonly names: SingletonNames
}

// ============================================================================
// Operation Model
// ============================================================================

/**
 * Represents an operation parameter.
 *
 * @since 1.0.0
 * @category model
 */
export interface OperationParameterModel {
  readonly odataName: string
  readonly name: string
  readonly odataType: string
  /** Resolved element type (see {@link PropertyModel.edmType}). */
  readonly edmType: string
  readonly typeMapping: TypeMapping
  readonly isNullable: boolean
  readonly isCollection: boolean
}

/**
 * Represents a function or action.
 *
 * @since 1.0.0
 * @category model
 */
export interface OperationModel {
  /** Fully qualified OData name (`Namespace.Name`). */
  readonly fqName: string
  /** Namespace the operation is declared in (used for bound operation URLs). */
  readonly namespace: string
  readonly odataName: string
  /** Final TypeScript function name. */
  readonly name: string
  /** Final name of the generated parameters interface (operations with parameters only). */
  readonly paramsTypeName?: string
  readonly type: "Function" | "Action"
  /** Name used in the URL of unbound operations: the FunctionImport/ActionImport name. */
  readonly urlName: string
  /** V2 `m:HttpMethod` of a function import. */
  readonly httpMethod?: "GET" | "POST"
  readonly isBound: boolean
  readonly bindingParameter?: OperationParameterModel
  readonly parameters: ReadonlyArray<OperationParameterModel>
  readonly returnType?: {
    readonly odataType: string
    readonly edmType: string
    readonly typeMapping: TypeMapping
    readonly isCollection: boolean
    readonly isNullable: boolean
  }
  readonly entitySetPath?: string
}

// ============================================================================
// Factory Functions
// ============================================================================

/**
 * Creates an empty data model.
 *
 * @since 1.0.0
 * @category constructors
 */
export const createDataModel = (
  version: ODataVersion,
  namespace: string,
  serviceName: string
): DataModel => ({
  version,
  namespace,
  serviceName,
  entityTypes: new Map(),
  complexTypes: new Map(),
  enumTypes: new Map(),
  entitySets: new Map(),
  singletons: new Map(),
  operations: new Map()
})
