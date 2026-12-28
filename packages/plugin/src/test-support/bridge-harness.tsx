import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { connectFakePair, waitForMessage } from '@rozenite/testing'
import { render } from '@testing-library/react'

import type { Session } from '../react-native/session'
import { useSessionDevTools } from '../react-native/session-dev-tools'
import { PLUGIN_ID } from '../shared/constants'
import type { SnowplowEventMap } from '../shared/protocol'

type Snapshot = SnowplowEventMap['snowplow:snapshot']

type Changes = SnowplowEventMap['snowplow:changes']

export interface Recorded {
	from: 'device' | 'panel'
	message: unknown
}

export interface Harness {
	changes: () => Changes[]
	// Every message either side put on the channel, for any plugin.
	log: () => Recorded[]
	panel: RozeniteDevToolsClient<SnowplowEventMap>
	// Sends a message without the type check, as a broken or older panel could.
	raw: (type: string, payload: unknown) => void
	// Forgets what was received so far.
	reset: () => void
	// Messages the device sent for this plugin. Unmounting also unregisters the agent tools, for the agent plugin.
	sentByDevice: () => number
	snapshots: () => Snapshot[]
	unmount: () => void
	// Unmounts the first of two hosts and keeps the second.
	unmountFirst: () => void
}

interface HostProps {
	channel: Channel
	session: Session
}

export const EMPTY_CONFIG = { keys: {}, registries: [] }

export const settle = () =>
	new Promise((resolve) => {
		setTimeout(resolve, 30)
	})

// Maps, because the lint rules allow mutating them and not arrays.
const append = <T,>(entries: Map<number, T>, entry: T) => {
	entries.set(entries.size, entry)
}

const pluginOf = (message: unknown) =>
	typeof message === 'object' && message !== null && 'pluginId' in message ? message.pluginId : null

const recording = (channel: Channel, from: Recorded['from'], log: Map<number, Recorded>): Channel => ({
	...channel,
	send: (message) => {
		append(log, { from, message })
		channel.send(message)
	},
})

const Host = ({ channel, session }: HostProps) => {
	useSessionDevTools(session, channel)

	return null
}

// The device answers only once its client is ready, and the bridge does not buffer, so the panel asks until it hears.
export const waitForSnapshot = async (
	panel: Harness['panel'],
	config: SnowplowEventMap['snowplow:request-snapshot'] = EMPTY_CONFIG,
	attempts = 50
): Promise<Snapshot> => {
	if (attempts === 0) {
		throw new Error('The device never answered snowplow:request-snapshot.')
	}

	const answer = waitForMessage<SnowplowEventMap, 'snowplow:snapshot'>(panel, 'snowplow:snapshot', { timeoutMs: 50 })

	panel.send('snowplow:request-snapshot', config)

	const snapshot = await answer.catch(() => null)

	return snapshot ?? waitForSnapshot(panel, config, attempts - 1)
}

export const mount = async (session: Session, twice = false): Promise<Harness> => {
	const pair = connectFakePair()
	const log = new Map<number, Recorded>()
	const device = recording(pair.device, 'device', log)
	const panelChannel = recording(pair.panel, 'panel', log)
	const panel = await getRozeniteDevToolsClient<SnowplowEventMap>(PLUGIN_ID, { channel: panelChannel })
	const changes = new Map<number, Changes>()
	const snapshots = new Map<number, Snapshot>()

	panel.onMessage('snowplow:changes', (change) => append(changes, change))
	panel.onMessage('snowplow:snapshot', (snapshot) => append(snapshots, snapshot))

	const hosts = (first: boolean) => (
		<>
			{first ? <Host key="first" channel={device} session={session} /> : null}
			{twice ? <Host key="second" channel={device} session={session} /> : null}
		</>
	)
	const view = render(hosts(true))

	await waitForSnapshot(panel)
	await settle()

	return {
		changes: () => [...changes.values()],
		log: () => [...log.values()],
		panel,
		raw: (type, payload) => panelChannel.send({ payload, pluginId: PLUGIN_ID, type }),
		reset: () => {
			changes.clear()
			snapshots.clear()
		},
		sentByDevice: () =>
			[...log.values()].filter(({ from, message }) => from === 'device' && pluginOf(message) === PLUGIN_ID).length,
		snapshots: () => [...snapshots.values()],
		unmount: view.unmount,
		unmountFirst: () => view.rerender(hosts(false)),
	}
}
