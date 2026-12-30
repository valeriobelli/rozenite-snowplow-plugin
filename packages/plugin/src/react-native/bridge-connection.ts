import type { RozeniteDevToolsClient } from '@rozenite/plugin-bridge'

import type { SnowplowEventMap } from '../shared/protocol'

import type { Batcher } from './bridge-batcher'
import { createBatcher } from './bridge-batcher'
import { decodeConfig, decodeTestRequest, isEmptyMessage } from './bridge-messages'
import type { StoreChange } from './capture/event-store'
import type { Session } from './session'
import { guard } from './session-validation'

type Client = RozeniteDevToolsClient<SnowplowEventMap>

type Snapshot = SnowplowEventMap['snowplow:snapshot']

type Disconnect = () => void

interface Connection {
	batcher: Batcher
	client: Client
	lastSentJson: Map<'trackers' | 'view', string>
	mount: symbol
	mounts: Set<symbol>
	session: Session
}

const mountsBySession = new WeakMap<Session, Set<symbol>>()

const mountsOf = (session: Session) => {
	const existing = mountsBySession.get(session)

	if (existing !== undefined) {
		return existing
	}

	const mounts = new Set<symbol>()

	mountsBySession.set(session, mounts)

	return mounts
}

const isOldestMount = ({ mount, mounts }: Connection) => mounts.values().next().value === mount

const send = <K extends keyof SnowplowEventMap>(connection: Connection, kind: K, payload: SnowplowEventMap[K]) => {
	if (!isOldestMount(connection)) {
		return
	}

	connection.client.send(kind, payload)
}

const viewOf = (session: Session) => {
	const trackers = session.store.trackers()

	return { registries: session.registries(), trackers, validation: trackers.some(({ validation }) => validation) }
}

const remember = (connection: Connection, { registries, trackers, validation }: ReturnType<typeof viewOf>) => {
	connection.lastSentJson.set('view', JSON.stringify([registries, validation]))
	connection.lastSentJson.set('trackers', JSON.stringify(trackers))
}

const sendSnapshot = (connection: Connection) => {
	const view = viewOf(connection.session)
	const snapshot: Snapshot = { ...view, events: connection.session.store.events() }

	connection.batcher.discard()
	remember(connection, view)
	send(connection, 'snowplow:snapshot', snapshot)
}

const flush = (connection: Connection, change: StoreChange) =>
	guard(() => {
		const { registries, trackers, validation } = viewOf(connection.session)

		if (JSON.stringify([registries, validation]) !== connection.lastSentJson.get('view')) {
			sendSnapshot(connection)

			return
		}

		const trackersJson = JSON.stringify(trackers)

		if (
			change.removed.length === 0 &&
			change.upserted.length === 0 &&
			trackersJson === connection.lastSentJson.get('trackers')
		) {
			return
		}

		connection.lastSentJson.set('trackers', trackersJson)
		send(connection, 'snowplow:changes', { ...change, trackers })
	})

const runOnOldestMount = (connection: Connection, run: () => void) =>
	guard(() => {
		if (!isOldestMount(connection)) {
			return
		}

		run()
	})

const applyConfig = (connection: Connection, payload: unknown) => {
	const config = decodeConfig(payload)

	if (config === null) {
		return
	}

	connection.session.applyPanelConfig(config)
	sendSnapshot(connection)
}

const testRegistry = (connection: Connection, payload: unknown) => {
	const request = decodeTestRequest(payload)

	if (request === null) {
		return
	}

	void connection.session
		.testRegistry(request.url)
		.then((result) =>
			guard(() => send(connection, 'snowplow:test-registry-result', { requestId: request.requestId, result }))
		)
		.catch(() => null)
}

const whenEmptyMessage = (payload: unknown, run: () => void) => {
	if (!isEmptyMessage(payload)) {
		return
	}

	run()
}

const listen = (connection: Connection) => {
	const { client, session } = connection

	const on = (kind: keyof SnowplowEventMap, run: (payload: unknown) => void) =>
		client.onMessage(kind, (payload) => runOnOldestMount(connection, () => run(payload)))

	return [
		on('snowplow:request-snapshot', (payload) => applyConfig(connection, payload)),
		on('snowplow:set-config', (payload) => applyConfig(connection, payload)),
		on('snowplow:test-registry', (payload) => testRegistry(connection, payload)),
		on('snowplow:clear', (payload) => whenEmptyMessage(payload, session.store.clear)),
		on('snowplow:recheck', (payload) => whenEmptyMessage(payload, session.recheck)),
	]
}

export const connect = (client: Client, session: Session): Disconnect => {
	const mount = Symbol('mount')

	const connection: Connection = {
		batcher: createBatcher((change) => flush(connection, change)),
		client,
		lastSentJson: new Map(),
		mount,
		mounts: mountsOf(session),
		session,
	}

	connection.mounts.add(mount)
	remember(connection, viewOf(session))

	const subscriptions = [
		...listen(connection),
		{ remove: session.store.subscribe((change) => connection.batcher.add(change)) },
		{ remove: session.subscribeToSetupChanges(() => connection.batcher.poke()) },
	]

	return () =>
		guard(() => {
			connection.mounts.delete(mount)
			connection.batcher.cancel()

			subscriptions.forEach((subscription) => {
				subscription.remove()
			})
		})
}
