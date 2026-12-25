// @generated — do not edit.

// Connector: kwagent (fabric-dataagent)

import type { ConnectorConfig } from '@microsoft/rayfin-connectors';
import type { FabricDataAgent } from '@microsoft/rayfin-connector-fabric-dataagent';

/**
 * Typed connector schema for "kwagent" (fabric-dataagent).
 * Plug into your AppConnectorsSchema in your RayfinClient setup.
 */
export type KwagentSchema = FabricDataAgent<
  'getInfo' | 'startTask' | 'getTask' | 'getTaskResult' | 'cancelTask'
>;

export const connectorConfig = {
  connector: 'fabric-dataagent',
} as const satisfies ConnectorConfig;
