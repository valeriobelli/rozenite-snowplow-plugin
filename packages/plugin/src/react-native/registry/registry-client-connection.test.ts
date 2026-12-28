import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { createServer } from 'node:http'

import { afterEach, expect, it } from 'vitest'

import { createRegistryClient } from './registry-client'
import type { Registry } from './registry-list'

type Handler = (request: IncomingMessage, response: ServerResponse) => void

const servers: Server[] = []

afterEach(async () => {
	await Promise.all(
		servers.splice(0).map(
			(server) =>
				new Promise((resolve) => {
					server.closeAllConnections()
					server.close(resolve)
				})
		)
	)
})

const start = async (handler: Handler) => {
	const server = createServer(handler)

	servers.push(server)
	await new Promise<void>((resolve) => {
		server.listen(0, '127.0.0.1', resolve)
	})

	const address = server.address()

	if (typeof address !== 'object' || address === null) {
		throw new Error('no address')
	}

	return `http://127.0.0.1:${address.port}`
}

const registry = (url: string): Registry => ({ key: 'secret-key', name: 'Acme', source: 'config', url })

const serve = (status: number, body: string, contentType = 'application/json'): Handler => {
	const handler: Handler = (_request, response) => {
		response.writeHead(status, { 'content-type': contentType })
		response.end(body)
	}

	return handler
}

const meta = (authInfo: Record<string, unknown>) => JSON.stringify({ authInfo, version: '0.12.0' })

const testAgainst = async (handler: Handler) => createRegistryClient(fetch).test(registry(await start(handler)))

const unreachable: typeof fetch = () => Promise.reject(new TypeError('Network request failed'))

// A fetch stub that answers as if /meta/server had redirected to another origin.
const landing: typeof fetch = () => {
	const response = new Response('{}', { status: 200 })

	Object.defineProperty(response, 'url', { value: 'https://other.example/meta/server' })

	return Promise.resolve(response)
}

it('tests a key through {base}/meta/server', async () => {
	const seen: IncomingMessage[] = []
	const answers = [
		serve(200, meta({ key: [], schema: 'READ', vendor: 'com.acme' })),
		serve(200, meta({ key: [], schema: null, vendor: '' })),
		serve(404, 'not found', 'text/plain'),
	]
	const base = await start((request, response) => {
		seen.push(request)
		answers[seen.length - 1]?.(request, response)
	})
	const client = createRegistryClient(fetch)

	await expect(client.test(registry(`${base}/api`))).resolves.toEqual({ kind: 'ok' })
	await expect(client.test(registry(`${base}/api`))).resolves.toEqual({ kind: 'rejected' })
	await expect(client.test(registry(`${base}/api`))).resolves.toEqual({ kind: 'untestable' })
	expect(seen.map(({ url }) => url)).toEqual(['/api/meta/server', '/api/meta/server', '/api/meta/server'])
	expect(seen[0]?.headers.apikey).toBe('secret-key')
})

it('rejects a key that has key permissions but no schema permission', async () => {
	await expect(testAgainst(serve(200, meta({ key: ['CREATE', 'DELETE'], schema: null, vendor: '' })))).resolves.toEqual(
		{ kind: 'rejected' }
	)
})

it.each([401, 403])('rejects a key when /meta/server answers %i', async (status) => {
	await expect(testAgainst(serve(status, '{}'))).resolves.toEqual({ kind: 'rejected' })
})

it('cannot test a server that answers /meta/server with something else', async () => {
	await expect(testAgainst(serve(200, '<html>index</html>', 'text/html'))).resolves.toEqual({ kind: 'untestable' })
	await expect(testAgainst(serve(200, JSON.stringify({ hello: 'world' })))).resolves.toEqual({ kind: 'untestable' })
})

it('fails the connection test on a server error', async () => {
	await expect(testAgainst(serve(500, '{}'))).resolves.toEqual({ kind: 'failed', reason: 'HTTP 500' })
})

it('fails the connection test on a network error', async () => {
	await expect(createRegistryClient(unreachable).test(registry('https://acme.test'))).resolves.toEqual({
		kind: 'failed',
		reason: 'network error',
	})
})

it('fails the connection test when /meta/server redirects to another origin with a key', async () => {
	await expect(createRegistryClient(landing).test(registry('https://acme.test'))).resolves.toEqual({
		kind: 'failed',
		reason: 'redirected to another host: the key may have been sent there',
		redirected: true,
	})
})
