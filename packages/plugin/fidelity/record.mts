import { createServer } from 'node:http'

import * as NodeHttpServer from '@effect/platform-node/NodeHttpServer'
import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import { FetchHttpClient } from 'effect/http'
import * as Layer from 'effect/Layer'
import { HOST_BIND_REACHABLE_FROM_DOCKER } from 'snowplow-micro-testing'

import { record } from './record/record.mts'

const settings = Config.all({
	keepMicro: Config.Boolean('KEEP_MICRO').pipe(Config.withDefault(false)),
	microPort: Config.Port('MICRO_PORT').pipe(Config.withDefault(9090)),
})

const platform = Layer.mergeAll(
	NodeHttpServer.layer(() => createServer(), { host: HOST_BIND_REACHABLE_FROM_DOCKER, port: 0 }),
	FetchHttpClient.layer
)

NodeRuntime.runMain(settings.pipe(Effect.flatMap(record), Effect.scoped, Effect.provide(platform)))
