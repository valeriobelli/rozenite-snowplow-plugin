import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

import * as Schema from 'effect/Schema'

import { badEvents, goodEvents, type Verdict, verdictsOf } from './micro-verdicts.mts'

const MICRO_IMAGE = 'snowplow/snowplow-micro:4.4.0'
const MICRO_PORT = Number(process.env.MICRO_PORT ?? 9090)
const MICRO = `http://127.0.0.1:${MICRO_PORT}`
const CONTEXTS = 'iglu:com.snowplowanalytics.snowplow/contexts/jsonschema/1-0-0'
const UNSTRUCT = 'iglu:com.snowplowanalytics.snowplow/unstruct_event/jsonschema/1-0-0'
const PAYLOAD = 'iglu:com.snowplowanalytics.snowplow/payload_data/jsonschema/1-0-4'
const DOCKER_REACHES_HOST_LOOPBACK = process.platform !== 'linux'
const REGISTRY_BIND = DOCKER_REACHES_HOST_LOOPBACK ? '127.0.0.1' : '0.0.0.0'

const casesUrl = new URL('../packages/plugin/src/react-native/validation/fidelity/cases.json', import.meta.url)

const resultsUrl = new URL(
	'../packages/plugin/src/react-native/validation/fidelity/micro-results.json',
	import.meta.url
)

const containerName = `rozenite-snowplow-fidelity-${process.pid}`

const igluSchema = Schema.StructWithRest(
	Schema.Struct({
		self: Schema.Struct({ format: Schema.String, name: Schema.String, vendor: Schema.String, version: Schema.String }),
	}),
	[Schema.Record(Schema.String, Schema.Unknown)]
)

type IgluSchema = typeof igluSchema.Type

const fidelityCase = Schema.Struct({
	data: Schema.optionalKey(Schema.Unknown),
	id: Schema.String,
	rawEntity: Schema.optionalKey(Schema.Unknown),
	schema: igluSchema,
	supersededBy: Schema.optionalKey(igluSchema),
})

type FidelityCase = typeof fidelityCase.Type

const decodeCases = Schema.decodeUnknownSync(Schema.Array(fidelityCase))

const run = (file: string, args: ReadonlyArray<string>) =>
	new Promise<void>((resolve, reject) => {
		execFile(file, args, (error) => {
			if (error === null) {
				resolve()
			} else {
				reject(new Error(error.message, { cause: error }))
			}
		})
	})

const poll = async (deadline: number, check: () => Promise<boolean>): Promise<boolean> => {
	if (await check()) {
		return true
	}

	if (Date.now() > deadline) {
		return false
	}

	await sleep(1000)

	return poll(deadline, check)
}

const selfPath = ({ self: { format, name, vendor, version } }: IgluSchema) => `${vendor}/${name}/${format}/${version}`

const startRegistry = (cases: ReadonlyArray<FidelityCase>) => {
	const files = new Map<string, string>(
		cases.flatMap((testCase) =>
			[testCase.schema, testCase.supersededBy]
				.filter((schema) => schema !== undefined)
				.map((schema) => [`/schemas/${selfPath(schema)}`, JSON.stringify(schema)] as const)
		)
	)

	const server = createServer((request, response) => {
		const body = files.get(request.url ?? '')

		console.log(`registry ${request.method} ${request.url} ${body === undefined ? 404 : 200}`)

		if (body === undefined) {
			response.writeHead(404).end()

			return
		}

		response.writeHead(200, { 'content-type': 'application/json' }).end(body)
	})

	return new Promise<Readonly<{ port: number; server: Server }>>((resolve, reject) => {
		server.listen(0, REGISTRY_BIND, () => {
			const address = server.address()

			if (address === null || typeof address === 'string') {
				reject(new Error(`registry has no TCP port: ${address}`))
			} else {
				resolve({ port: address.port, server })
			}
		})
	})
}

const removeContainer = () => run('docker', ['rm', '-f', containerName]).catch(() => null)

const startMicro = async (registryPort: number) => {
	await run('docker', [
		'run',
		'--detach',
		'--name',
		containerName,
		'--add-host=host.docker.internal:host-gateway',
		'--publish',
		`127.0.0.1:${MICRO_PORT}:9090`,
		'--env',
		`MICRO_IGLU_REGISTRY_URL=http://host.docker.internal:${registryPort}`,
		MICRO_IMAGE,
	])

	const ready = await poll(Date.now() + 120_000, () =>
		fetch(`${MICRO}/micro/all`).then(
			(response) => response.ok,
			() => false
		)
	)

	if (!ready) {
		throw new Error('Micro did not start within two minutes')
	}
}

const isContexts = (raw: unknown) =>
	typeof raw === 'object' && raw !== null && 'schema' in raw && raw.schema === CONTEXTS

const contextsOf = (raw: unknown) => (isContexts(raw) ? raw : { data: [raw], schema: CONTEXTS })

const toPayload = (testCase: FidelityCase) => {
	const common = {
		aid: testCase.id,
		dtm: String(Date.now()),
		eid: randomUUID(),
		p: 'mob',
		tv: 'rozenite-fidelity-0',
	}

	if (testCase.rawEntity === undefined) {
		return {
			...common,
			e: 'ue',
			ue_pr: JSON.stringify({
				data: { data: testCase.data, schema: `iglu:${selfPath(testCase.schema)}` },
				schema: UNSTRUCT,
			}),
		}
	}

	return { ...common, co: JSON.stringify(contextsOf(testCase.rawEntity)), e: 'se', se_ac: 'case', se_ca: 'fidelity' }
}

const send = async (testCase: FidelityCase) => {
	const response = await fetch(`${MICRO}/com.snowplowanalytics.snowplow/tp2`, {
		body: JSON.stringify({ data: [toPayload(testCase)], schema: PAYLOAD }),
		headers: { 'content-type': 'application/json; charset=utf-8' },
		method: 'POST',
	})

	if (!response.ok) {
		throw new Error(`collector answered ${response.status} for ${testCase.id}`)
	}
}

const getJson = async <A, I>(path: string, schema: Schema.Codec<A, I>) => {
	const response = await fetch(`${MICRO}${path}`)

	if (!response.ok) {
		throw new Error(`${path} answered ${response.status}`)
	}

	return Schema.decodeUnknownSync(schema)(await response.json())
}

const readVerdicts = async () => {
	const [good, bad] = await Promise.all([getJson('/micro/good', goodEvents), getJson('/micro/bad', badEvents)])

	return verdictsOf(good, bad)
}

const waitForVerdicts = async (
	ids: ReadonlyArray<string>,
	deadline: number
): Promise<Readonly<{ missing: ReadonlyArray<string>; results: ReadonlyMap<string, Verdict> }>> => {
	const results = await readVerdicts()
	const missing = ids.filter((id) => !results.has(id))

	if (missing.length === 0 || Date.now() > deadline) {
		return { missing, results }
	}

	await sleep(1000)

	return waitForVerdicts(ids, deadline)
}

const formatLikeTheRepo = (url: URL) => run('pnpm', ['exec', 'oxfmt', fileURLToPath(url)])

const record = async (cases: ReadonlyArray<FidelityCase>, registryPort: number) => {
	await removeContainer()
	await startMicro(registryPort)
	await fetch(`${MICRO}/micro/reset`)
	await cases.reduce((previous, testCase) => previous.then(() => send(testCase)), Promise.resolve())

	const ids = cases.map((testCase) => testCase.id)
	const { missing, results } = await waitForVerdicts(ids, Date.now() + 60_000)

	const sorted = Object.fromEntries(
		ids
			.toSorted((a, b) => a.localeCompare(b))
			.flatMap((id) => {
				const verdict = results.get(id)

				return verdict === undefined ? [] : [[id, verdict] as const]
			})
	)

	await writeFile(resultsUrl, `${JSON.stringify(sorted, null, '\t')}\n`)
	await formatLikeTheRepo(resultsUrl)

	Object.entries(sorted).forEach(([id, { verdict }]) => {
		console.log(`${verdict.padEnd(4)} ${id}`)
	})

	if (missing.length > 0) {
		console.error(`no verdict for: ${missing.join(', ')}`)

		return 1
	}

	return 0
}

const keepMicro = () => (process.env.KEEP_MICRO ?? '') !== ''

const main = async () => {
	const cases = decodeCases(JSON.parse(await readFile(casesUrl, 'utf8')))
	const registry = await startRegistry(cases)

	console.log(`registry on ${REGISTRY_BIND}:${registry.port}`)

	process.on('SIGINT', () => {
		void removeContainer().finally(() => process.exit(130))
	})

	try {
		return await record(cases, registry.port)
	} finally {
		if (keepMicro()) {
			console.log(`keeping ${containerName}`)
		} else {
			await removeContainer()
		}

		registry.server.close()
	}
}

process.exit(
	await main().catch((error: unknown) => {
		console.error(error)

		return 1
	})
)
