import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import * as Schedule from 'effect/Schedule'
import * as Schema from 'effect/Schema'

const MICRO_IMAGE = 'snowplow/snowplow-micro:4.4.0'
const PAYLOAD = 'iglu:com.snowplowanalytics.snowplow/payload_data/jsonschema/1-0-4'
const DOCKER_REACHES_HOST_LOOPBACK = process.platform !== 'linux'

export const HOST_BIND_REACHABLE_FROM_DOCKER = DOCKER_REACHES_HOST_LOOPBACK ? '127.0.0.1' : '0.0.0.0'

export const MICRO_STARTUP_TIMEOUT_MS = 180_000

const goodEvents = Schema.Array(
	Schema.Struct({
		event: Schema.Struct({ app_id: Schema.optionalKey(Schema.NullOr(Schema.String)), event_id: Schema.String }),
	})
)

const badEvents = Schema.Array(
	Schema.Struct({
		errors: Schema.optionalKey(Schema.Array(Schema.Unknown)),
		rawEvent: Schema.Struct({
			parameters: Schema.Struct({ aid: Schema.optionalKey(Schema.String), eid: Schema.optionalKey(Schema.String) }),
		}),
	})
)

export type GoodEvent = (typeof goodEvents.Type)[number]

export type BadEvent = (typeof badEvents.Type)[number]

const docker = Effect.fnUntraced(function* (args: ReadonlyArray<string>) {
	const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
	const exitCode = yield* spawner.exitCode(ChildProcess.make('docker', args, { stderr: 'inherit' }))

	return yield* exitCode === ChildProcessSpawner.ExitCode(0)
		? Effect.void
		: Effect.fail(new Error(`docker ${args.join(' ')} exited with ${exitCode}`))
})

const removeContainer = (container: string) =>
	ChildProcessSpawner.ChildProcessSpawner.pipe(
		Effect.flatMap((spawner) => spawner.exitCode(ChildProcess.make('docker', ['rm', '--force', container]))),
		Effect.ignore
	)

export const startMicro = Effect.fnUntraced(function* (
	options: Readonly<{ container: string; keep: boolean; port: number; registryPort: number }>
) {
	yield* Effect.acquireRelease(removeContainer(options.container), () =>
		options.keep ? Console.log(`keeping ${options.container}`) : removeContainer(options.container)
	)

	yield* docker([
		'run',
		'--detach',
		'--name',
		options.container,
		// upstream: https://github.com/docker/cli/blob/v29.10.2/docs/reference/commandline/container_run.md#L1280-L1285 only Docker Desktop resolves host.docker.internal by itself, so on Linux the container needs it mapped to host-gateway
		'--add-host=host.docker.internal:host-gateway',
		'--publish',
		`127.0.0.1:${options.port}:9090`,
		'--env',
		`MICRO_IGLU_REGISTRY_URL=http://host.docker.internal:${options.registryPort}`,
		MICRO_IMAGE,
	])

	const client = (yield* HttpClient.HttpClient).pipe(
		HttpClient.mapRequest(HttpClientRequest.prependUrl(`http://127.0.0.1:${options.port}`)),
		HttpClient.filterStatusOk
	)

	yield* client.get('/micro/all').pipe(
		Effect.retry({ schedule: Schedule.spaced('1 second') }),
		Effect.timeout(MICRO_STARTUP_TIMEOUT_MS),
		Effect.mapError(() => new Error(`Micro did not answer within ${MICRO_STARTUP_TIMEOUT_MS / 1000} seconds`))
	)

	return {
		bad: client.get('/micro/bad').pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(badEvents))),
		good: client.get('/micro/good').pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(goodEvents))),
		reset: client.get('/micro/reset').pipe(Effect.asVoid),
		track: (payload: Readonly<Record<string, unknown>>) =>
			HttpClientRequest.post('/com.snowplowanalytics.snowplow/tp2').pipe(
				HttpClientRequest.bodyJsonUnsafe({ data: [payload], schema: PAYLOAD }),
				client.execute,
				Effect.asVoid
			),
	}
})

export type Micro = Effect.Success<ReturnType<typeof startMicro>>
