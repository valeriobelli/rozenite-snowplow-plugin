import { defineAgentToolDescriptors } from '@rozenite/agent-shared'

import { snowplowToolDefinitions } from './src/shared/agent-tools'
import { PLUGIN_ID } from './src/shared/constants'

export const snowplowTools = defineAgentToolDescriptors(PLUGIN_ID, snowplowToolDefinitions)

export { PLUGIN_ID, snowplowToolDefinitions }

export type {
	EventRow,
	GetEventArgs,
	ListEventsArgs,
	ListEventsResult,
	NoArgs,
	TrackerRow,
} from './src/shared/agent-tools'
export type { CapturedEvent, DeliveryState, FieldError, PartResult, SchemaState } from './src/shared/types'
