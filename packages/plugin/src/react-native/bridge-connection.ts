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

interface Connection {
	batcher: Batcher
	client: Client
	mount: symbol
	mounts: Set<symbol>
	// What the panel was last told, as JSON, so a flush can tell whether it needs a fresh snapshot.
	sent: Map<'trackers' | 'view', string>
	session: Session
}

// Every mount of the hook registers here; only the oldest one talks, so mounting it twice sends each change once.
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

const isActive = ({ mount, mounts }: Connection) => mounts.values().next().value === mount

const send = <K extends keyof SnowplowEventMap>(connection: Connection, kind: K, payload: SnowplowEventMap[K]) => {
	if (!isActive(connection)) {
		return
	}

	connection.client.send(kind, payload)
}

const viewOf = (session: Session) => {
	const trackers = session.store.trackers()

	return { registries: session.registries(), trackers, validation: trackers.some(({ validation }) => validation) }
}

const remember = (connection: Connection, { registries, trackers, validation }: ReturnType<typeof viewOf>) => {
	connection.sent.set('view', JSON.stringify([registries, validation]))
	connection.sent.set('trackers', JSON.stringify(trackers))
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

		if (JSON.stringify([registries, validation]) !== connection.sent.get('view')) {
			sendSnapshot(connection)

			return
		}

		const trackersJson = JSON.stringify(trackers)

		if (
			change.removed.length === 0 &&
			change.upserted.length === 0 &&
			trackersJson === connection.sent.get('trackers')
		) {
			return
		}

		connection.sent.set('trackers', trackersJson)
		send(connection, 'snowplow:changes', { ...change, trackers })
	})

// A plugin error never reaches the app, and only the talking mount acts, so a command runs once.
const handle = (connection: Connection, run: () => void) =>
	guard(() => {
		if (!isActive(connection)) {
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

const whenEmpty = (payload: unknown, run: () => void) => {
	if (!isEmptyMessage(payload)) {
		return
	}

	run()
}

const listen = (connection: Connection) => {
	const { client, session } = connection
	const on = (kind: keyof SnowplowEventMap, run: (payload: unknown) => void) =>
		client.onMessage(kind, (payload) => handle(connection, () => run(payload)))

	return [
		on('snowplow:request-snapshot', (payload) => applyConfig(connection, payload)),
		on('snowplow:set-config', (payload) => applyConfig(connection, payload)),
		on('snowplow:test-registry', (payload) => testRegistry(connection, payload)),
		on('snowplow:clear', (payload) => whenEmpty(payload, session.store.clear)),
		on('snowplow:recheck', (payload) => whenEmpty(payload, session.recheck)),
	]
}

// Returns the function that disconnects; after it runs, nothing more is sent.
export const connect = (client: Client, session: Session): (() => void) => {
	const mount = Symbol('mount')
	const connection: Connection = {
		batcher: createBatcher((change) => flush(connection, change)),
		client,
		mount,
		mounts: mountsOf(session),
		sent: new Map(),
		session,
	}

	connection.mounts.add(mount)
	remember(connection, viewOf(session))

	const subscriptions = [
		...listen(connection),
		{ remove: session.store.subscribe((change) => connection.batcher.add(change)) },
		{ remove: session.subscribe(() => connection.batcher.poke()) },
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
