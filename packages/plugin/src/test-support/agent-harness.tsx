import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
// From plugin-bridge rather than @rozenite/testing, whose ESM build would bring a second plugin-bridge context.
import { getRozeniteDevToolsClient, RozeniteChannelProvider } from '@rozenite/plugin-bridge'
import { connectFakePair, waitForMessage } from '@rozenite/testing'
import { render, waitFor } from '@testing-library/react'
import { expect } from 'vitest'

import type { Session } from '../react-native/session'
import { useSessionDevTools } from '../react-native/session-dev-tools'
import { snowplowToolDefinitions } from '../shared/agent-tools'
import { PLUGIN_ID } from '../shared/constants'

// The bridge registers agent tools under its own plugin id, not the plugin's.
const AGENT_PLUGIN_ID = 'rozenite-agent'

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

// A type alias, not an interface: Rozenite requires TEventMap extends Record<string, unknown>.
// oxlint-disable-next-line typescript/consistent-type-definitions
type AgentEventMap = {
	'agent-session-ready': { sessionId?: string }
	'register-tool': { tools: RegisteredTool[] }
	// oxlint-disable-next-line functional/functional-parameters -- a message field named by the bridge, not `arguments`.
	'tool-call': { arguments: unknown; callId: string; toolName: string }
	'tool-result': ToolResult
	'unregister-tool': { toolNames: string[] }
}

export interface AgentHarness {
	call: (toolName: string, args?: unknown) => Promise<ToolResult>
	registered: () => RegisteredTool[]
	// Every result the device sent, for any call.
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

// Only the agent client connects: no panel is open, as when an agent inspects the app on its own.
export const mountAgent = async (session: Session, twice = false): Promise<AgentHarness> => {
	const pair = connectFakePair()
	const agent = await getRozeniteDevToolsClient<AgentEventMap>(AGENT_PLUGIN_ID, { channel: pair.panel })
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

	const view = render(
		// The agent tools take their channel from the provider, and the rest of the hook from the argument.
		<RozeniteChannelProvider channel={pair.device}>
			<Host channel={pair.device} session={session} />
			{twice ? <Host channel={pair.device} session={session} /> : null}
		</RozeniteChannelProvider>
	)

	await waitFor(() => expect(registered.size).toBe(TOOL_COUNT))

	return {
		call: (toolName, args) => callTool(agent, globalThis.crypto.randomUUID(), toolName, args),
		registered: () => [...registered.values()],
		results: () => [...results.values()],
		unmount: view.unmount,
	}
}
