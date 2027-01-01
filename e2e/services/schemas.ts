import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { defineService } from 'e2e'
import { HOST_BIND_REACHABLE_FROM_DOCKER } from 'snowplow-micro-testing'

import { SCHEMAS_PORT } from '../support/hosts'

const SCHEMAS_FOLDER = fileURLToPath(new URL('../../example/snowplow/schemas', import.meta.url))

const SCHEMA_PATH_WITHOUT_DOT_SEGMENTS = /^\/schemas((?:\/[\w-][\w.-]*)+)$/u

const schemaFile = (url = '') => {
	const relative = SCHEMA_PATH_WITHOUT_DOT_SEGMENTS.exec(url)?.[1]

	return relative === undefined ? null : join(SCHEMAS_FOLDER, relative)
}

const readSchema = (file: string) => readFile(file, 'utf8').catch(() => null)

const respondWithSchema = async (url: string | undefined, response: ServerResponse) => {
	const file = schemaFile(url)
	const body = file === null ? null : await readSchema(file)

	if (body === null) {
		response.writeHead(404).end()

		return
	}

	response.writeHead(200, { 'content-type': 'application/json' }).end(body)
}

export const schemas = defineService({
	async *start({ signal }) {
		const server = createServer((request, response) => {
			respondWithSchema(request.url, response).catch(() => response.writeHead(500).end())
		})

		server.listen({ host: HOST_BIND_REACHABLE_FROM_DOCKER, port: SCHEMAS_PORT, signal })
		await once(server, 'listening', { signal })

		yield { port: SCHEMAS_PORT }

		server.close()
		server.closeAllConnections()
		await once(server, 'close')
	},
})
