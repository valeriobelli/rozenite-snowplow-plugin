import { createServer } from 'node:http'

import * as NodeHttpServer from '@effect/platform-node/NodeHttpServer'
import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import { FetchHttpClient } from 'effect/http'
import * as Layer from 'effect/Layer'

import { record } from './record-micro/record.mts'

const DOCKER_REACHES_HOST_LOOPBACK = process.platform !== 'linux'
const REGISTRY_BIND = DOCKER_REACHES_HOST_LOOPBACK ? '127.0.0.1' : '0.0.0.0'

const settings = Config.all({
	keepMicro: Config.Boolean('KEEP_MICRO').pipe(Config.withDefault(false)),
	microPort: Config.Port('MICRO_PORT').pipe(Config.withDefault(9090)),
	registryBind: Config.succeed(REGISTRY_BIND),
})

const platform = Layer.mergeAll(
	NodeHttpServer.layer(() => createServer(), { host: REGISTRY_BIND, port: 0 }),
	FetchHttpClient.layer
)

NodeRuntime.runMain(settings.pipe(Effect.flatMap(record), Effect.scoped, Effect.provide(platform)))
