import type { RozeniteDevToolsRequestClient } from '@rozenite/plugin-bridge'
import { useRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { PLUGIN_ID } from '../shared/constants'
import type { RegistryView, SnowplowEventMap, TrackerView } from '../shared/protocol'
import { normalizeUrl } from '../shared/registry-url'

import { decodeChanges, decodeSnapshot, decodeTestAnswer } from './device-messages'
import type { DeviceView } from './device-view'
import { mergeChanges } from './device-view'
import { createPanelStorage } from './storage'

type Client = RozeniteDevToolsRequestClient<SnowplowEventMap>

type PanelConfig = SnowplowEventMap['snowplow:set-config']

type TestResult = SnowplowEventMap['snowplow:test-registry-result']['result']

export interface Device {
	clear: () => void
	config: PanelConfig
	events: DeviceView['events']
	recheck: () => void
	registries: RegistryView[]
	setConfig: (config: PanelConfig) => void
	status: 'connecting' | 'ready' | 'waiting'
	testRegistry: (url: string) => Promise<TestResult>
	trackers: TrackerView[]
	validation: boolean
}

// Effects without a subscription still return a cleanup, so every path of the effect returns the same kind of value.
const noCleanup = () => null

const SNAPSHOT_RETRY_MS = 500

// Longer than the app's 5-second registry timeout, so a slow registry is reported by the app, not as silence.
const TEST_TIMEOUT_MS = 10_000

const NO_ANSWER: TestResult = { kind: 'failed', reason: 'no answer from the app' }

const browserStorage = () =>
	createPanelStorage(
		() => localStorage,
		() => sessionStorage
	)

const configUrlsOf = (view: DeviceView | null) =>
	(view?.registries ?? []).filter(({ source }) => source === 'config').map(({ url }) => url)

const testWith = async (client: Client | null, url: string): Promise<TestResult> => {
	if (client === null) {
		return NO_ANSWER
	}

	try {
		const answer = decodeTestAnswer(
			await client.request({
				payload: { url: normalizeUrl(url) },
				requestType: 'snowplow:test-registry',
				responseType: 'snowplow:test-registry-result',
				timeoutMs: TEST_TIMEOUT_MS,
			})
		)

		return answer?.result ?? NO_ANSWER
	} catch {
		return NO_ANSWER
	}
}

type ViewSetter = (update: (current: DeviceView | null) => DeviceView | null) => void

const listen = (client: Client, setView: ViewSetter, setAsking: (asking: boolean) => void) => [
	client.onMessage('snowplow:snapshot', (payload) => {
		const snapshot = decodeSnapshot(payload)

		if (snapshot === null) {
			return
		}

		// A snapshot replaces the panel's contents.
		setView(() => snapshot)
		setAsking(false)
	}),
	client.onMessage('snowplow:changes', (payload) => {
		const changes = decodeChanges(payload)

		if (changes === null) {
			return
		}

		setView((current) => (current === null ? null : mergeChanges(current, changes)))
	}),
	// The status stays 'ready' and the old events stay up: the app answers within one round trip, and the snapshot then
	// replaces them, which avoids a blank flash on every app reload.
	client.onMessage('plugin-mounted', () => setAsking(true)),
]

// The bridge does not replay lost messages, so the panel asks until a snapshot arrives, and again when the app remounts.
const useSnapshot = (client: Client | null, config: { current: PanelConfig }) => {
	const [view, setView] = useState<DeviceView | null>(null)
	const [asking, setAsking] = useState(true)

	useEffect(() => {
		if (client === null) {
			return noCleanup
		}

		const subscriptions = listen(client, setView, setAsking)

		return () => subscriptions.forEach((subscription) => subscription.remove())
	}, [client])

	useEffect(() => {
		if (client === null || !asking) {
			return noCleanup
		}

		const request = () => client.send('snowplow:request-snapshot', config.current)

		request()

		const timer = setInterval(request, SNAPSHOT_RETRY_MS)

		return () => clearInterval(timer)
	}, [asking, client, config])

	return view
}

const statusOf = (client: Client | null, view: DeviceView | null): Device['status'] => {
	if (client === null) {
		return 'connecting'
	}

	return view === null ? 'waiting' : 'ready'
}

const useConfig = (client: Client | null) => {
	const [storage] = useState(browserStorage)
	const [config, setConfigState] = useState(() => storage.load())
	// The snapshot requests read the latest config without restarting their timer.
	const latest = useRef(config)

	const save = useCallback(
		(next: PanelConfig, configUrls: string[]) => {
			const saved = storage.save(next, configUrls)

			latest.current = saved
			setConfigState(saved)
			client?.send('snowplow:set-config', saved)
		},
		[client, storage]
	)

	return { config, latest, save }
}

export const useDevice = (): Device => {
	const client = useRozeniteDevToolsClient<SnowplowEventMap>({ pluginId: PLUGIN_ID })
	const { config, latest, save } = useConfig(client)
	const view = useSnapshot(client, latest)
	// Keys of registries declared in the app's config survive even though the panel does not list them. Before the
	// first snapshot those registries are unknown, so no key that might belong to one is dropped.
	const setConfig = useCallback(
		(next: PanelConfig) => save(next, view === null ? Object.keys(next.keys) : configUrlsOf(view)),
		[save, view]
	)

	return useMemo(
		() => ({
			clear: () => client?.send('snowplow:clear', {}),
			config,
			events: view?.events ?? [],
			recheck: () => client?.send('snowplow:recheck', {}),
			registries: view?.registries ?? [],
			setConfig,
			status: statusOf(client, view),
			testRegistry: (url: string) => testWith(client, url),
			trackers: view?.trackers ?? [],
			validation: view?.validation ?? false,
		}),
		[client, config, setConfig, view]
	)
}
