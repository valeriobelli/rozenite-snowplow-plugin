import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { createServer } from 'node:http'

import { afterEach, expect, it, vi } from 'vitest'

import type { IgluKey } from '../validation/parts'

import type { Answer } from './registry-client'
import { createRegistryClient, REDIRECTED_WITH_KEY } from './registry-client'
import type { Registry } from './registry-list'

type Handler = (request: IncomingMessage, response: ServerResponse) => void

const servers: Server[] = []

afterEach(async () => {
	vi.useRealTimers()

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

const key: IgluKey = { format: 'jsonschema', name: 'button_click', vendor: 'com.acme', version: [1, 0, 0] }

const schema = {
	self: { format: 'jsonschema', name: 'button_click', vendor: 'com.acme', version: '1-0-0' },
	type: 'object',
}

const registry = (url: string, apiKey: null | string = null): Registry => ({
	key: apiKey,
	name: 'Acme',
	source: 'config',
	url,
})

const fetchFrom = (url: string, apiKey: null | string = null) =>
	createRegistryClient(fetch).fetchSchema(registry(url, apiKey), key, {
		bypassCache: false,
		signal: new AbortController().signal,
	})

const serve = (status: number, body: string, contentType = 'application/json'): Handler => {
	const handler: Handler = (_request, response) => {
		response.writeHead(status, { 'content-type': contentType })
		response.end(body)
	}

	return handler
}

const endingOn =
	(finalUrl: string, status: number, body: string): typeof fetch =>
	() => {
		const response = new Response(body, { status })

		Object.defineProperty(response, 'url', { value: finalUrl })

		return Promise.resolve(response)
	}

const hangingUntilAborted: typeof fetch = (_input, init) =>
	new Promise((_resolve, reject) => {
		init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
	})

const unreachable: typeof fetch = () => Promise.reject(new TypeError('Network request failed'))

it('requests {base}/schemas/{vendor}/{name}/{format}/{version} with the apikey header', async () => {
	const seen: IncomingMessage[] = []

	const base = await start((request, response) => {
		seen.push(request)
		serve(200, JSON.stringify(schema))(request, response)
	})

	await expect(fetchFrom(base, 'secret-key')).resolves.toEqual({ kind: 'schema', schema })
	expect(seen.map(({ url }) => url)).toEqual(['/schemas/com.acme/button_click/jsonschema/1-0-0'])
	expect(seen[0]?.headers.apikey).toBe('secret-key')
})

it('sends no apikey header without a key', async () => {
	const seen: IncomingMessage[] = []

	const base = await start((request, response) => {
		seen.push(request)
		serve(200, JSON.stringify(schema))(request, response)
	})

	await fetchFrom(base)
	expect(seen[0]?.headers).not.toHaveProperty('apikey')
})

it('accepts a schema served as application/octet-stream', async () => {
	const base = await start(serve(200, JSON.stringify(schema), 'application/octet-stream'))

	await expect(fetchFrom(base)).resolves.toEqual({ kind: 'schema', schema })
})

it('maps 404 to missing', async () => {
	const base = await start(serve(404, 'not found', 'text/plain'))

	await expect(fetchFrom(base)).resolves.toEqual({ kind: 'missing' })
})

it.each([400, 401, 403, 408, 429, 500])('maps %i to failed', async (status) => {
	const base = await start(serve(status, '{}'))

	await expect(fetchFrom(base, 'secret-key')).resolves.toEqual({ kind: 'failed', reason: `HTTP ${status}` })
})

it('fails on a body that is not JSON', async () => {
	const base = await start(serve(200, '<html>index</html>', 'text/html'))

	await expect(fetchFrom(base)).resolves.toEqual({ kind: 'failed', reason: 'the answer is not JSON' })
})

it('fails when self does not match the request', async () => {
	const other = { ...schema, self: { ...schema.self, version: '1-0-1' } }
	const base = await start(serve(200, JSON.stringify(other)))

	await expect(fetchFrom(base)).resolves.toEqual({
		kind: 'failed',
		reason: 'the schema does not declare the requested vendor, name, format and version',
	})
})

it('fails when the schema has no self block', async () => {
	const base = await start(serve(200, JSON.stringify([schema])))

	await expect(fetchFrom(base)).resolves.toMatchObject({ kind: 'failed' })
})

it('gives up after 5 seconds', async () => {
	vi.useFakeTimers()

	const answer = createRegistryClient(hangingUntilAborted).fetchSchema(registry('https://acme.test'), key, {
		bypassCache: false,
		signal: new AbortController().signal,
	})

	const settled = vi.fn<(answer: Answer) => void>()

	void answer.then(settled)
	await vi.advanceTimersByTimeAsync(4999)
	expect(settled).not.toHaveBeenCalled()
	await vi.advanceTimersByTimeAsync(1)
	await expect(answer).resolves.toEqual({ kind: 'failed', reason: 'timed out after 5 seconds' })
})

it('stops when the caller aborts', async () => {
	const controller = new AbortController()

	const answer = createRegistryClient(hangingUntilAborted).fetchSchema(registry('https://acme.test'), key, {
		bypassCache: false,
		signal: controller.signal,
	})

	controller.abort()
	await expect(answer).resolves.toEqual({ kind: 'failed', reason: 'cancelled' })
})

it('bypasses the HTTP cache on request', async () => {
	const stub = vi.fn<typeof fetch>(endingOn('https://acme.test/x', 404, ''))

	await createRegistryClient(stub).fetchSchema(registry('https://acme.test'), key, {
		bypassCache: true,
		signal: new AbortController().signal,
	})

	expect(stub.mock.calls[0]?.[1]).toMatchObject({ cache: 'no-store' })
})

it('fails when a request with a key ends on another origin', async () => {
	const client = createRegistryClient(endingOn('https://other.example/schemas/x', 200, JSON.stringify(schema)))

	await expect(
		client.fetchSchema(registry('https://acme.test/api', 'secret-key'), key, {
			bypassCache: false,
			signal: new AbortController().signal,
		})
	).resolves.toEqual({
		kind: 'failed',
		reason: 'redirected to another host: the key may have been sent there',
		redirected: true,
	})

	expect(REDIRECTED_WITH_KEY).toBe('redirected to another host: the key may have been sent there')
})

it('treats a different case or a default port as the same origin', async () => {
	const client = createRegistryClient(endingOn('HTTPS://Acme.test:443/api/schemas/x', 200, JSON.stringify(schema)))

	await expect(
		client.fetchSchema(registry('https://acme.test/api', 'secret-key'), key, {
			bypassCache: false,
			signal: new AbortController().signal,
		})
	).resolves.toEqual({ kind: 'schema', schema })
})

it('accepts a redirect when there is no key', async () => {
	const target = await start(serve(200, JSON.stringify(schema)))

	const base = await start((request, response) => {
		response.writeHead(302, { location: `${target}${String(request.url)}` })
		response.end()
	})

	await expect(fetchFrom(base)).resolves.toEqual({ kind: 'schema', schema })
})

it('returns cancelled without fetching when the signal is already aborted', async () => {
	const stub = vi.fn<typeof fetch>(hangingUntilAborted)
	const controller = new AbortController()

	controller.abort()

	await expect(
		createRegistryClient(stub).fetchSchema(registry('https://acme.test'), key, {
			bypassCache: false,
			signal: controller.signal,
		})
	).resolves.toEqual({ kind: 'failed', reason: 'cancelled' })

	expect(stub).not.toHaveBeenCalled()
})

it('fails on a network error', async () => {
	await expect(
		createRegistryClient(unreachable).fetchSchema(registry('https://acme.test'), key, {
			bypassCache: false,
			signal: new AbortController().signal,
		})
	).resolves.toEqual({ kind: 'failed', reason: 'network error' })
})

it('keeps every key of the schema, not only the declared self block', async () => {
	const withExtras = { ...schema, description: 'kept', properties: { label: { type: 'string' } } }
	const base = await start(serve(200, JSON.stringify(withExtras)))

	await expect(fetchFrom(base)).resolves.toEqual({ kind: 'schema', schema: withExtras })
})

it('accepts a keyed answer with an empty url, which means the platform did not report where it ended', async () => {
	const client = createRegistryClient(endingOn('', 200, JSON.stringify(schema)))

	await expect(
		client.fetchSchema(registry('https://acme.test', 'secret-key'), key, {
			bypassCache: false,
			signal: new AbortController().signal,
		})
	).resolves.toEqual({ kind: 'schema', schema })
})
