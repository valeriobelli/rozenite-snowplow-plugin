import { fileURLToPath } from 'node:url'

import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import { HOST_BIND_REACHABLE_FROM_DOCKER, startMicro } from 'snowplow-micro-testing'

import { fidelityCases } from '../cases.mts'
import type { Verdict } from '../micro-results.mts'

import { run } from './command.mts'
import { send, waitForVerdicts } from './micro.mts'
import { startRegistry } from './registry.mts'

const resultsPath = fileURLToPath(new URL('../micro-results.json', import.meta.url))

const writeResults = Effect.fnUntraced(function* (ids: ReadonlyArray<string>, results: ReadonlyMap<string, Verdict>) {
	const sorted = Object.fromEntries(
		ids
			.toSorted((a, b) => a.localeCompare(b))
			.flatMap((id) => {
				const verdict = results.get(id)

				return verdict === undefined ? [] : [[id, verdict] as const]
			})
	)

	const fs = yield* FileSystem.FileSystem

	yield* fs.writeFileString(resultsPath, `${JSON.stringify(sorted, null, '\t')}\n`)
	yield* run('pnpm', ['exec', 'oxfmt', resultsPath])
	yield* Effect.forEach(Object.entries(sorted), ([id, { verdict }]) => Console.log(`${verdict.padEnd(4)} ${id}`))
})

export const record = Effect.fnUntraced(function* (settings: Readonly<{ keepMicro: boolean; microPort: number }>) {
	const registryPort = yield* startRegistry(fidelityCases)

	yield* Console.log(`registry on ${HOST_BIND_REACHABLE_FROM_DOCKER}:${registryPort}`)

	const micro = yield* startMicro({
		container: `rozenite-snowplow-fidelity-${process.pid}`,
		keep: settings.keepMicro,
		port: settings.microPort,
		registryPort,
	})

	yield* micro.reset
	yield* Effect.forEach(fidelityCases, (testCase) => send(micro, testCase), { discard: true })

	const ids = fidelityCases.map((testCase) => testCase.id)
	const results = yield* waitForVerdicts(micro, ids)

	yield* writeResults(ids, results)

	const missing = ids.filter((id) => !results.has(id))

	return yield* missing.length === 0 ? Effect.void : Effect.fail(new Error(`no verdict for: ${missing.join(', ')}`))
})
