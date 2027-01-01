import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import { HttpServer, HttpServerRequest, HttpServerResponse } from 'effect/http'
import { NetAddress } from 'effect/net'

import { type FidelityCase, selfPath } from '../cases.mts'

const registryFiles = (cases: ReadonlyArray<FidelityCase>): ReadonlyMap<string, string> =>
	new Map(
		cases.flatMap((testCase) =>
			[testCase.schema, testCase.supersededBy]
				.filter((schema) => schema !== undefined)
				.map((schema) => [`/schemas/${selfPath(schema)}`, JSON.stringify(schema)] as const)
		)
	)

const serveSchemas = (files: ReadonlyMap<string, string>) =>
	Effect.gen(function* () {
		const request = yield* HttpServerRequest.HttpServerRequest
		const body = files.get(request.url)

		yield* Console.log(`registry ${request.method} ${request.url} ${body === undefined ? 404 : 200}`)

		return body === undefined
			? HttpServerResponse.empty({ status: 404 })
			: HttpServerResponse.text(body, { contentType: 'application/json' })
	})

export const startRegistry = Effect.fnUntraced(function* (cases: ReadonlyArray<FidelityCase>) {
	const { address } = yield* HttpServer.HttpServer

	if (NetAddress.isUnixPathAddress(address)) {
		return yield* Effect.fail(new Error(`registry listens on ${address.path}, not a TCP port`))
	}

	yield* HttpServer.serveEffect()(serveSchemas(registryFiles(cases)))

	return address.port
})
