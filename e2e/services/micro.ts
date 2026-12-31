import { execFile } from 'node:child_process'

import { defineService } from 'e2e'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as Schedule from 'effect/Schedule'
import * as Schema from 'effect/Schema'

import { MICRO_PORT, SCHEMAS_PORT } from '../support/hosts'

const docker = (args: string[], signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		execFile('docker', args, { signal }, (error) => {
			if (error !== null) {
				reject(new Error(`docker ${args[0] ?? ''} failed: ${error.message}`, { cause: error }))

				return
			}

			resolve()
		})
	})

const MICRO_IMAGE = 'snowplow/snowplow-micro:4.4.0'

const MICRO_URL = `http://127.0.0.1:${MICRO_PORT}`

const IMAGE_PULL_AND_BOOT_MS = 180_000

const decodeGood = Schema.decodeUnknownResult(
	Schema.Array(Schema.Struct({ event: Schema.Struct({ event_id: Schema.String }) }))
)

const decodeBad = Schema.decodeUnknownResult(
	Schema.Array(
		Schema.Struct({ rawEvent: Schema.Struct({ parameters: Schema.Struct({ eid: Schema.optional(Schema.String) }) }) })
	)
)

const microJson = async (path: string) => {
	const response = await fetch(`${MICRO_URL}${path}`)

	if (!response.ok) {
		throw new Error(`Micro answered ${response.status} to ${path}`)
	}

	const body: unknown = await response.json()

	return body
}

const goodEventIds = async () => {
	const good = decodeGood(await microJson('/micro/good'))

	if (Result.isFailure(good)) {
		throw new TypeError(`Unexpected /micro/good answer: ${good.failure.message}`)
	}

	return good.success.map(({ event }) => event.event_id)
}

const badEventIds = async () => {
	const bad = decodeBad(await microJson('/micro/bad'))

	if (Result.isFailure(bad)) {
		throw new TypeError(`Unexpected /micro/bad answer: ${bad.failure.message}`)
	}

	return bad.success.flatMap(({ rawEvent }) => (rawEvent.parameters.eid === undefined ? [] : [rawEvent.parameters.eid]))
}

const waitUntilMicroAnswers = (signal: AbortSignal) =>
	Effect.runPromise(
		Effect.retry(
			Effect.tryPromise(() => microJson('/micro/all')),
			{ schedule: Schedule.spaced('1 second'), times: IMAGE_PULL_AND_BOOT_MS / 1000 }
		),
		{ signal }
	)

export const micro = defineService({
	async *start({ signal }) {
		const container = `rozenite-snowplow-e2e-micro-${process.pid}`

		try {
			await docker(
				[
					'run',
					'--detach',
					'--name',
					container,
					'--add-host=host.docker.internal:host-gateway',
					'--publish',
					`127.0.0.1:${MICRO_PORT}:9090`,
					'--env',
					`MICRO_IGLU_REGISTRY_URL=http://host.docker.internal:${SCHEMAS_PORT}`,
					MICRO_IMAGE,
				],
				signal
			)

			await waitUntilMicroAnswers(signal)

			yield {
				bad: badEventIds,
				good: goodEventIds,
				reset: async () => {
					await microJson('/micro/reset')
				},
			}
		} finally {
			await docker(['rm', '--force', container]).catch(() => null)
		}
	},
	startupTimeout: IMAGE_PULL_AND_BOOT_MS,
})
