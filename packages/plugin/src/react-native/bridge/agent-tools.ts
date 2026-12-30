import type { AgentEventMap, AgentTool, ToolCallPayload, ToolResultPayload } from '@rozenite/agent-shared'
import { AGENT_MESSAGE_TYPES, AGENT_PLUGIN_ID } from '@rozenite/agent-shared'
import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useEffect } from 'react'

import { PLUGIN_ID } from '../../shared/constants'
import { guard } from '../session/validation'

import { useClient } from './use-client'

type AgentClient = RozeniteDevToolsClient<AgentEventMap>

export interface PluginAgentTool {
	handler: (args: unknown) => Promise<unknown>
	tool: AgentTool
}

const DEFAULT_CHANNEL = {}

const agentClients = new WeakMap<object, Promise<AgentClient | null>>()

const openAgentClientOrNull = async (channel: Channel | undefined): Promise<AgentClient | null> => {
	try {
		return await getRozeniteDevToolsClient<AgentEventMap>(
			AGENT_PLUGIN_ID,
			channel === undefined ? undefined : { channel }
		)
	} catch {
		return null
	}
}

// upstream: https://github.com/callstackincubator/rozenite/blob/bc4b7e7fbe038dcb33c129eac0c8be8521ca8cce/packages/plugin-bridge/src/client.ts#L263-L275 closing a client closes the channel every client shares, which then stops following DevTools reconnects, so this client is opened once per channel and never closed
const sharedAgentClient = (channel: Channel | undefined): Promise<AgentClient | null> => {
	const key = channel ?? DEFAULT_CHANNEL
	const existing = agentClients.get(key)

	if (existing !== undefined) {
		return existing
	}

	const opened = openAgentClientOrNull(channel)

	agentClients.set(key, opened)

	return opened
}

const qualifiedName = (tool: AgentTool) => `${PLUGIN_ID}.${tool.name}`

const resultOf = async (handler: PluginAgentTool['handler'], { arguments: args, callId }: ToolCallPayload) => {
	try {
		return { callId, result: await handler(args), success: true }
	} catch (error) {
		return { callId, error: error instanceof Error ? error.message : String(error), success: false }
	}
}

const answer = async (client: AgentClient, handler: PluginAgentTool['handler'], call: ToolCallPayload) => {
	const response: ToolResultPayload = await resultOf(handler, call)

	guard(() => {
		client.send(AGENT_MESSAGE_TYPES.toolResult, response)
	})
}

const register = (client: AgentClient, tools: readonly PluginAgentTool[]) => {
	const handlers = new Map(tools.map(({ handler, tool }) => [qualifiedName(tool), handler]))
	const definitions = tools.map(({ tool }) => ({ ...tool, name: qualifiedName(tool) }))

	const announce = () =>
		guard(() => {
			client.send(AGENT_MESSAGE_TYPES.registerTool, { tools: definitions })
		})

	const calls = client.onMessage(AGENT_MESSAGE_TYPES.toolCall, (call) => {
		const handler = handlers.get(call.toolName)

		if (handler === undefined) {
			return
		}

		void answer(client, handler, call)
	})

	const sessions = client.onMessage(AGENT_MESSAGE_TYPES.agentSessionReady, announce)

	announce()

	return () => {
		guard(() => {
			client.send(AGENT_MESSAGE_TYPES.unregisterTool, { toolNames: [...handlers.keys()] })
		})

		sessions.remove()
		calls.remove()
	}
}

export const usePluginAgentTools = (
	tools: readonly PluginAgentTool[],
	enabled: boolean,
	channel: Channel | undefined
): void => {
	const client = useClient(sharedAgentClient, channel)

	useEffect(() => (client === null || !enabled ? undefined : register(client, tools)), [client, enabled, tools])
}
