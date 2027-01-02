import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { connectFakePair, waitForMessage } from '@rozenite/testing'
import { render, waitFor } from '@testing-library/react'
import { expect } from 'vitest'

import { useSessionDevTools } from '../react-native/session/dev-tools'
import type { Session } from '../react-native/session/session'
import { snowplowToolDefinitions } from '../shared/agent-tools'
import { PLUGIN_ID } from '../shared/constants'

const AGENT_BRIDGE_PLUGIN_ID = 'rozenite-agent'

const TOOL_COUNT = Object.keys(snowplowToolDefinitions).length

export interface RegisteredTool {
	description: string
	inputSchema: Record<string, unknown>
	name: string
	readOnly?: boolean
}

export interface ToolResult {
	callId: string
	error?: string
	result?: unknown
	success: boolean
}

// upstream: https://github.com/callstackincubator/rozenite/blob/bc4b7e7fbe038dcb33c129eac0c8be8521ca8cce/packages/plugin-bridge/src/client.ts#L64-L66 an event map must fit Record<string, unknown>, which an interface does not
// oxlint-disable-next-line typescript/consistent-type-definitions
type AgentEventMap = {
	'agent-session-ready': { sessionId?: string }
	'register-tool': { tools: RegisteredTool[] }
	// oxlint-disable-next-line functional/functional-parameters
	'tool-call': { arguments: unknown; callId: string; toolName: string }
	'tool-result': ToolResult
	'unregister-tool': { toolNames: string[] }
}

export interface AgentHarness {
	call: (toolName: string, args?: unknown) => Promise<ToolResult>
	channel: Channel
	dropFirstMount: () => void
	registered: () => RegisteredTool[]
	results: () => ToolResult[]
	unmount: () => void
}

interface HostProps {
	channel: Channel
	session: Session
}

const Host = ({ channel, session }: HostProps) => {
	useSessionDevTools(session, channel)

	return null
}

const callTool = (agent: RozeniteDevToolsClient<AgentEventMap>, callId: string, toolName: string, args: unknown) => {
	const answer = waitForMessage<AgentEventMap, 'tool-result'>(
		agent,
		'tool-result',
		{ timeoutMs: 2000 },
		(payload) => payload.callId === callId
	)

	agent.send('tool-call', { arguments: args, callId, toolName: `${PLUGIN_ID}.${toolName}` })

	return answer
}

export const mountAgent = async (session: Session, twice = false): Promise<AgentHarness> => {
	const pair = connectFakePair()
	const agent = await getRozeniteDevToolsClient<AgentEventMap>(AGENT_BRIDGE_PLUGIN_ID, { channel: pair.panel })
	const registered = new Map<string, RegisteredTool>()
	const results = new Map<number, ToolResult>()

	agent.onMessage('register-tool', ({ tools }) => {
		tools.forEach((tool) => {
			registered.set(tool.name, tool)
		})
	})

	agent.onMessage('unregister-tool', ({ toolNames }) => {
		toolNames.forEach((name) => {
			registered.delete(name)
		})
	})

	agent.onMessage('tool-result', (result) => {
		results.set(results.size, result)
	})

	const hosts = (first: boolean) => (
		<>
			{first ? <Host channel={pair.device} key="first" session={session} /> : null}
			{twice ? <Host channel={pair.device} key="second" session={session} /> : null}
		</>
	)

	const view = render(hosts(true))

	await waitFor(() => expect(registered.size).toBe(TOOL_COUNT))

	return {
		call: (toolName, args) => callTool(agent, globalThis.crypto.randomUUID(), toolName, args),
		channel: pair.device,
		dropFirstMount: () => {
			view.rerender(hosts(false))
		},
		registered: () => [...registered.values()],
		results: () => [...results.values()],
		unmount: view.unmount,
	}
}
