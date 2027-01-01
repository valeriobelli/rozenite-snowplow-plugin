import { randomUUID } from 'node:crypto'

import * as Clock from 'effect/Clock'
import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import * as Schedule from 'effect/Schedule'

import { eventFields, type FidelityCase } from '../cases.mts'
import type { Verdict } from '../micro-results.mts'

import { exitCodeOf, run } from './command.mts'
import { badEvents, goodEvents, verdictsOf } from './verdicts.mts'

const MICRO_IMAGE = 'snowplow/snowplow-micro:4.4.0'
const PAYLOAD = 'iglu:com.snowplowanalytics.snowplow/payload_data/jsonschema/1-0-4'

const containerName = `rozenite-snowplow-fidelity-${process.pid}`

const removeContainer = exitCodeOf('docker', ['rm', '-f', containerName]).pipe(Effect.ignore)

export const startMicro = Effect.fnUntraced(function* (registryPort: number, microPort: number, keepMicro: boolean) {
	yield* Effect.acquireRelease(removeContainer, () =>
		keepMicro ? Console.log(`keeping ${containerName}`) : removeContainer
	)

	yield* run('docker', [
		'run',
		'--detach',
		'--name',
		containerName,
		'--add-host=host.docker.internal:host-gateway',
		'--publish',
		`127.0.0.1:${microPort}:9090`,
		'--env',
		`MICRO_IGLU_REGISTRY_URL=http://host.docker.internal:${registryPort}`,
		MICRO_IMAGE,
	])

	const micro = (yield* HttpClient.HttpClient).pipe(
		HttpClient.mapRequest(HttpClientRequest.prependUrl(`http://127.0.0.1:${microPort}`)),
		HttpClient.filterStatusOk
	)

	yield* micro.get('/micro/all').pipe(
		Effect.retry(Schedule.spaced('1 second')),
		Effect.timeout('2 minutes'),
		Effect.mapError(() => new Error('Micro did not start within two minutes'))
	)

	return micro
})

export const send = Effect.fnUntraced(function* (micro: HttpClient.HttpClient, testCase: FidelityCase) {
	const now = yield* Clock.currentTimeMillis

	yield* HttpClientRequest.post('/com.snowplowanalytics.snowplow/tp2').pipe(
		HttpClientRequest.bodyJsonUnsafe({
			data: [
				{
					aid: testCase.id,
					dtm: String(now),
					eid: randomUUID(),
					p: 'mob',
					tv: 'rozenite-fidelity-0',
					...eventFields(testCase),
				},
			],
			schema: PAYLOAD,
		}),
		micro.execute,
		Effect.mapError((cause) => new Error(`collector rejected ${testCase.id}`, { cause }))
	)
})

const readVerdicts = (micro: HttpClient.HttpClient) =>
	Effect.all([
		micro.get('/micro/good').pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(goodEvents))),
		micro.get('/micro/bad').pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(badEvents))),
	]).pipe(Effect.map(([good, bad]) => verdictsOf(good, bad)))

export const waitForVerdicts = (micro: HttpClient.HttpClient, ids: ReadonlyArray<string>) =>
	readVerdicts(micro).pipe(
		Effect.repeat({
			schedule: Schedule.spaced('1 second'),
			times: 60,
			until: (results: ReadonlyMap<string, Verdict>) => ids.every((id) => results.has(id)),
		})
	)
