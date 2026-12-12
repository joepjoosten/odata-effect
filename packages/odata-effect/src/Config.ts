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
import * as Context from "effect/Context"

// ============================================================================
// Configuration
// ============================================================================

/**
 * Configuration for the OData client.
 *
 * This configuration is used by both V2 and V4 operations.
 *
 * @since 1.0.0
 * @category models
 */
export interface ODataClientConfigService {
  /** The base URL of the OData service (e.g., "https://server.com") */
  readonly baseUrl: string
  /** The service path (e.g., "/sap/opu/odata/sap/MY_SERVICE/") */
  readonly servicePath: string
  /**
   * When true, PUT, PATCH, and DELETE requests are tunneled via POST
   * using the X-HTTP-Method header. This is useful when firewalls or
   * proxies block these HTTP methods.
   *
   * @default false
   */
  readonly useTunneling?: boolean | undefined
  /**
   * SAP client (mandant). When set, `sap-client=<value>` is added to every
   * request URL.
   *
   * @since 1.4.0
   */
  readonly sapClient?: string | undefined
}

/**
 * OData client configuration tag.
 *
 * This is the unified configuration context used by both V2 and V4 operations.
 * You only need to provide this once, and it will work with both OData versions.
 *
 * @since 1.0.0
 * @category context
 */
export const ODataClientConfig: Context.Service<ODataClientConfigService, ODataClientConfigService> = Context.Service(
  "ODataClientConfig"
)

export type ODataClientConfig = ODataClientConfigService
