import { fileURLToPath } from 'node:url'

import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'

import { decodeCases, registryFiles } from './cases.mts'
import { run } from './command.mts'
import { send, startMicro, waitForVerdicts } from './micro.mts'
import { startRegistry } from './registry.mts'
import type { Verdict } from './verdicts.mts'

const fidelityPath = (file: string) =>
	fileURLToPath(new URL(`../../packages/plugin/src/react-native/validation/fidelity/${file}`, import.meta.url))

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
	const resultsPath = fidelityPath('micro-results.json')

	yield* fs.writeFileString(resultsPath, `${JSON.stringify(sorted, null, '\t')}\n`)
	yield* run('pnpm', ['exec', 'oxfmt', resultsPath])
	yield* Effect.forEach(Object.entries(sorted), ([id, { verdict }]) => Console.log(`${verdict.padEnd(4)} ${id}`))
})

export const record = Effect.fnUntraced(function* (
	settings: Readonly<{ keepMicro: boolean; microPort: number; registryBind: string }>
) {
	const fs = yield* FileSystem.FileSystem
	const cases = yield* decodeCases(yield* fs.readFileString(fidelityPath('cases.json')))
	const registryPort = yield* startRegistry(registryFiles(cases))

	yield* Console.log(`registry on ${settings.registryBind}:${registryPort}`)

	const micro = yield* startMicro(registryPort, settings.microPort, settings.keepMicro)

	yield* micro.get('/micro/reset')
	yield* Effect.forEach(cases, (testCase) => send(micro, testCase), { discard: true })

	const ids = cases.map((testCase) => testCase.id)
	const results = yield* waitForVerdicts(micro, ids)

	yield* writeResults(ids, results)

	const missing = ids.filter((id) => !results.has(id))

	return yield* missing.length === 0 ? Effect.void : Effect.fail(new Error(`no verdict for: ${missing.join(', ')}`))
})
