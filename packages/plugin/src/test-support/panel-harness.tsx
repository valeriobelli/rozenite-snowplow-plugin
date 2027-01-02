import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient, RozeniteChannelProvider } from '@rozenite/plugin-bridge'
import { connectFakePair } from '@rozenite/testing'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'

import { PLUGIN_ID } from '../shared/constants'
import type { SnowplowEventMap } from '../shared/protocol'
import type { CapturedEvent } from '../shared/types'
import { useDevice } from '../ui/use-device'

type Kind = keyof SnowplowEventMap

export interface Received {
	kind: Kind
	payload: unknown
}

export interface PanelHarness {
	device: RozeniteDevToolsClient<SnowplowEventMap>
	raw: (type: string, payload: unknown) => void
	received: () => Received[]
	reset: () => void
	result: { current: ReturnType<typeof useDevice> }
}

export const event = (eid: string, overrides: Partial<CapturedEvent> = {}): CapturedEvent => ({
	delivery: 'queued',
	eid,
	entitiesOnly: false,
	name: `event ${eid}`,
	namespace: 'app',
	parts: [],
	payload: {},
	previousSession: false,
	schemaState: 'checking',
	timestamp: 1,
	...overrides,
})

export const TRACKER = { endpoint: 'https://collector.test', eventCount: 1, namespace: 'app', validation: true }

export const CONFIG_REGISTRY = {
	keySet: false,
	name: 'Config',
	source: 'config' as const,
	url: 'https://config.test',
	warning: null,
}

export const snapshot = (events: CapturedEvent[]): SnowplowEventMap['snowplow:snapshot'] => ({
	events,
	registries: [CONFIG_REGISTRY],
	trackers: [TRACKER],
	validation: true,
})

const KINDS: Kind[] = [
	'snowplow:request-snapshot',
	'snowplow:set-config',
	'snowplow:clear',
	'snowplow:recheck',
	'snowplow:test-registry',
]

export const requests = (received: Received[]) => received.filter(({ kind }) => kind === 'snowplow:request-snapshot')

interface PanelChannelProps {
	channel: Channel
	children: ReactNode
}

export const PanelChannel = ({ channel, children }: PanelChannelProps) => (
	// upstream: https://github.com/callstackincubator/rozenite/blob/bc4b7e7fbe038dcb33c129eac0c8be8521ca8cce/packages/plugin-bridge/src/channel/provider.tsx#L4-L10 role is Rozenite's protocol side, not an ARIA role
	// oxlint-disable-next-line jsx-a11y/aria-role
	<RozeniteChannelProvider channel={channel} role="panel">
		{children}
	</RozeniteChannelProvider>
)

export const renderDevice = (channel: Channel) => {
	const wrapper = ({ children }: { children: ReactNode }) => <PanelChannel channel={channel}>{children}</PanelChannel>

	return renderHook(() => useDevice(), { wrapper }).result
}

export const flush = async (ms = 0) => {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms)
	})
}

export const mountPanel = async (): Promise<PanelHarness> => {
	const pair = connectFakePair()
	const device = await getRozeniteDevToolsClient<SnowplowEventMap>(PLUGIN_ID, { channel: pair.device })
	const received = new Map<number, Received>()

	KINDS.forEach((kind) => {
		device.onMessage(kind, (payload) => {
			received.set(received.size, { kind, payload })
		})
	})

	const result = renderDevice(pair.panel)

	await flush()

	return {
		device,
		raw: (type, payload) => pair.device.send({ payload, pluginId: PLUGIN_ID, type }),
		received: () => [...received.values()],
		reset: () => received.clear(),
		result,
	}
}
