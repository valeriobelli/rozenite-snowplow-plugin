import type { RozeniteConfig } from '@rozenite/vite-plugin'

import type { SnowplowEventMap } from './src/shared/protocol'
import type { CapturedEvent, SchemaState } from './src/shared/types'

type Snapshot = SnowplowEventMap['snowplow:snapshot']

// upstream: https://github.com/callstackincubator/rozenite/blob/bc4b7e7fbe038dcb33c129eac0c8be8521ca8cce/packages/vite-plugin/src/load-config.ts#L123-L134 Rozenite compiles only this file to CommonJS and runs it without require, so it imports types but no values, and checks the panel's messages by hand
const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value)

const isStringMap = (value: unknown) =>
	isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string')

const isRegistry = (value: unknown) =>
	isRecord(value) && typeof value.name === 'string' && typeof value.url === 'string'

const isPanelConfig = (value: unknown): value is SnowplowEventMap['snowplow:set-config'] =>
	isRecord(value) && isStringMap(value.keys) && Array.isArray(value.registries) && value.registries.every(isRegistry)

const isTestRequest = (value: unknown): value is SnowplowEventMap['snowplow:test-registry'] =>
	isRecord(value) && typeof value.requestId === 'string' && typeof value.url === 'string'

const configRegistries = (snapshot: Snapshot, configValue: SnowplowEventMap['snowplow:set-config']) => [
	...snapshot.registries.filter(({ source }) => source !== 'panel'),
	...configValue.registries.map(({ name, url }) => ({
		keySet: typeof configValue.keys[url] === 'string' && configValue.keys[url] !== '',
		name,
		source: 'panel' as const,
		url,
		warning: null,
	})),
]

const withPanelConfig = (snapshot: Snapshot, value: unknown): Snapshot => {
	if (!isPanelConfig(value)) {
		return snapshot
	}

	return { ...snapshot, registries: configRegistries(snapshot, value) }
}

const eventSchema = 'iglu:com.acme/example/jsonschema/1-0-1'
const entitySchema = 'iglu:com.acme/device/jsonschema/1-0-0'

const eventEnvelope = (data: unknown) =>
	JSON.stringify({
		data: { data, schema: eventSchema },
		schema: 'iglu:com.snowplowanalytics.snowplow/unstruct_event/jsonschema/1-0-0',
	})

const entitiesEnvelope = JSON.stringify({
	data: [{ data: { model: 'simulator' }, schema: entitySchema }],
	schema: 'iglu:com.snowplowanalytics.snowplow/contexts/jsonschema/1-0-0',
})

const part = (state: Exclude<SchemaState, 'no-schema'>, index = 0) => ({
	errors:
		state === 'invalid'
			? [
					{ path: '/orderId', received: 'bad', rule: 'expected string' },
					{ path: '/code', received: 'a-1', rule: 'pattern: ^[A-Z]{2}-[0-9]+$' },
				]
			: [],
	ignoredKeywords: [],
	index,
	kind: 'event' as const,
	...(state === 'valid' ? { registry: 'Acme Iglu', validatedWith: '1-0-1' } : {}),
	schema: eventSchema,
	state,
})

const HTTP_OUTCOME: Record<CapturedEvent['delivery'], Pick<CapturedEvent, 'http'>> = {
	delivered: { http: { status: 200 } },
	failed: { http: { message: 'Bad request', status: 400 } },
	queued: {},
	retrying: { http: { message: 'Network request failed' } },
}

const event = (
	eid: string,
	delivery: CapturedEvent['delivery'],
	schemaState: SchemaState,
	overrides: Partial<CapturedEvent> = {}
): CapturedEvent => ({
	delivery,
	eid,
	entitiesOnly: false,
	...HTTP_OUTCOME[delivery],
	name: 'example',
	namespace: 'main',
	parts: schemaState === 'no-schema' ? [] : [part(schemaState)],
	payload: { e: 'ue', ue_pr: eventEnvelope({ code: 'AB-12', orderId: eid }) },
	previousSession: false,
	schemaState,
	timestamp: 1_798_000_000_000,
	...overrides,
})

const registryViews: Snapshot['registries'] = [
	{ keySet: false, name: 'Acme Iglu', source: 'config', url: 'https://iglu.example.test', warning: null },
	{
		keySet: true,
		name: 'Redirecting registry',
		source: 'config',
		url: 'https://redirect.example.test',
		warning: 'redirected to another host: the key may have been sent there',
	},
]

const trackers: Snapshot['trackers'] = [
	{ endpoint: 'https://collector.example.test', eventCount: 9, namespace: 'main', validation: true },
	{ endpoint: 'https://other.example.test', eventCount: 1, namespace: 'other', validation: true },
]

const populatedSnapshot: Snapshot = {
	events: [
		event('queued-valid', 'queued', 'valid'),
		event('delivered-invalid', 'delivered', 'invalid'),
		event('retrying-checking', 'retrying', 'checking'),
		event('failed-not-found', 'failed', 'not-found'),
		event('unverifiable', 'delivered', 'unverifiable'),
		event('not-checked', 'queued', 'not-checked'),
		event('entities-valid', 'delivered', 'valid', {
			entitiesOnly: true,
			name: 'structured event',
			parts: [{ ...part('valid'), kind: 'entity', schema: entitySchema }],
			payload: { co: entitiesEnvelope, e: 'se', se_ac: 'add', se_ca: 'cart' },
		}),
		event('no-schema', 'delivered', 'no-schema', { payload: { e: 'se', se_ac: 'add', se_ca: 'cart' } }),
		event('previous-session', 'failed', 'valid', { previousSession: true }),
	],
	registries: registryViews,
	trackers,
	validation: true,
}

const emptySnapshot: Snapshot = { events: [], registries: registryViews, trackers, validation: true }

const sendSnapshot = (send: (type: string, payload: unknown) => void, snapshot: Snapshot) =>
	send('snowplow:snapshot', snapshot)

const config: RozeniteConfig = {
	dev: {
		flows: [
			{
				autoRun: true,
				name: 'Simulated Snowplow device',
				run: ({ onMessage, send, signal }) => {
					const state = new Map<'snapshot', Snapshot>([['snapshot', populatedSnapshot]])
					const snapshot = () => state.get('snapshot') ?? emptySnapshot

					const subscriptions = [
						onMessage({ direction: 'out', type: 'snowplow:request-snapshot' }, ({ payload }) => {
							state.set('snapshot', withPanelConfig(snapshot(), payload))
							sendSnapshot(send, snapshot())
						}),
						onMessage({ direction: 'out', type: 'snowplow:set-config' }, ({ payload }) => {
							state.set('snapshot', withPanelConfig(snapshot(), payload))
							sendSnapshot(send, snapshot())
						}),
						onMessage({ direction: 'out', type: 'snowplow:clear' }, () => {
							state.set('snapshot', { ...snapshot(), events: [] })
							sendSnapshot(send, snapshot())
						}),
						onMessage({ direction: 'out', type: 'snowplow:recheck' }, () => sendSnapshot(send, snapshot())),
						onMessage({ direction: 'out', type: 'snowplow:test-registry' }, ({ payload }) => {
							if (!isTestRequest(payload)) {
								return
							}

							send('snowplow:test-registry-result', {
								requestId: payload.requestId,
								result: { kind: 'untestable' },
							})
						}),
					]

					sendSnapshot(send, snapshot())

					return new Promise<void>((resolve) => {
						signal.addEventListener(
							'abort',
							() => {
								subscriptions.forEach(({ remove }) => remove())
								resolve()
							},
							{ once: true }
						)
					})
				},
			},
		],
		presets: [
			{ name: 'Snapshot: all states', payload: populatedSnapshot, type: 'snowplow:snapshot' },
			{ name: 'Snapshot: empty', payload: emptySnapshot, type: 'snowplow:snapshot' },
		],
	},
	panels: [{ name: 'Snowplow', source: './src/ui/panel.tsx' }],
}

export default config
