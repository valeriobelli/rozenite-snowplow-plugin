import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
// From plugin-bridge rather than @rozenite/testing, whose ESM build would bring a second plugin-bridge context.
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
	// Sends without the type check, as a broken or older app could.
	raw: (type: string, payload: unknown) => void
	// What the app received from the panel, oldest first.
	received: () => Received[]
	// Forgets what was received so far.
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

// Renders the panel hook on the panel end of a channel, as the DevTools frame does.
export const renderDevice = (channel: Channel) => {
	const wrapper = ({ children }: { children: ReactNode }) => (
		// Rozenite's prop, not an ARIA role: it tells the bridge this side is the panel.
		// oxlint-disable-next-line jsx-a11y/aria-role
		<RozeniteChannelProvider channel={channel} role="panel">
			{children}
		</RozeniteChannelProvider>
	)

	return renderHook(() => useDevice(), { wrapper }).result
}

// Lets the fake channel deliver and React commit what it received; needs fake timers.
export const flush = async (ms = 0) => {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms)
	})
}

// The panel hook against a scripted app, which records what it hears and answers only when a test tells it to.
export const mountPanel = async (): Promise<PanelHarness> => {
	const pair = connectFakePair()
	const device = await getRozeniteDevToolsClient<SnowplowEventMap>(PLUGIN_ID, { channel: pair.device })
	// A Map, because the lint rules allow mutating it and not arrays.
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
