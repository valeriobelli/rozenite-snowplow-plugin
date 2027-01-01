import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import { HttpServer, HttpServerRequest, HttpServerResponse } from 'effect/http'
import { NetAddress } from 'effect/net'

const serveSchemas = (files: ReadonlyMap<string, string>) =>
	Effect.gen(function* () {
		const request = yield* HttpServerRequest.HttpServerRequest
		const body = files.get(request.url)

		yield* Console.log(`registry ${request.method} ${request.url} ${body === undefined ? 404 : 200}`)

		return body === undefined
			? HttpServerResponse.empty({ status: 404 })
			: HttpServerResponse.text(body, { contentType: 'application/json' })
	})

export const startRegistry = Effect.fnUntraced(function* (files: ReadonlyMap<string, string>) {
	const { address } = yield* HttpServer.HttpServer

	if (NetAddress.isUnixPathAddress(address)) {
		return yield* Effect.fail(new Error(`registry listens on ${address.path}, not a TCP port`))
	}

	yield* HttpServer.serveEffect()(serveSchemas(files))

	return address.port
})
