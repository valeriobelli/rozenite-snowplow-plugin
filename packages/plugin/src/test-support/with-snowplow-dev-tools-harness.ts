import type { CorePlugin, EmitterConfiguration } from '@snowplow/tracker-core'
import { buildStructEvent, newEmitter, trackerCore } from '@snowplow/tracker-core'
import { vi } from 'vitest'

import { createEventStore } from '../react-native/capture/event-store'
import { createWrapper } from '../react-native/capture/with-snowplow-dev-tools'

import { close, listen, urlOf } from './local-server'

interface CollectorRequest {
	body: string
	method: string
	url: string
}

export interface TestConfig extends EmitterConfiguration {
	encodeBase64?: boolean
	namespace: string
	plugins?: CorePlugin[]
}

export const ENTITY = { data: { id: 'café ☕' }, schema: 'iglu:com.acme/entity/jsonschema/1-0-0' }

export const struct = (action = 'add') => buildStructEvent({ action, category: 'cart' })

export const startTrackerLikeReactNative = (config: TestConfig) => {
	const emitter = newEmitter({ connectionTimeout: 1000, ...config })

	const core = trackerCore({
		base64: config.encodeBase64 ?? false,
		callback: (builder) => {
			void emitter.input(builder.build())
		},
	})

	config.plugins?.forEach((plugin) => core.addPlugin({ plugin }))

	return { core, emitter }
}

export const startDevTools = async () => {
	const status = new Map<'code', number>([['code', 200]])
	const requests = new Map<number, CollectorRequest>()

	const server = await listen((request, response) => {
		const chunks = new Map<number, Buffer>()

		request.on('data', (chunk: Buffer) => {
			chunks.set(chunks.size, chunk)
		})

		request.on('end', () => {
			requests.set(requests.size, {
				body: Buffer.concat([...chunks.values()]).toString(),
				method: request.method ?? '',
				url: request.url ?? '',
			})

			response.writeHead(status.get('code') ?? 200, { 'access-control-allow-origin': '*' })
			response.end()
		})
	})

	const endpoint = urlOf(server)
	const store = createEventStore()
	const onRegistries = vi.fn<(registries: { name: string; url: string }[]) => void>()

	return {
		close: () => close(server),
		config: (extra: Partial<TestConfig> = {}): TestConfig => ({ endpoint, namespace: 'app', ...extra }),
		deliveries: () => store.events().map((event) => event.delivery),
		endpoint,
		onRegistries,
		requests: () => [...requests.values()],
		respondWith: (code: number) => status.set('code', code),
		store,
		wrap: createWrapper({ onRegistries, store }),
	}
}

export type DevTools = Awaited<ReturnType<typeof startDevTools>>
