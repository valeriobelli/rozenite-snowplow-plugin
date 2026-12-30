import { afterEach, expect, it, vi } from 'vitest'

import type { IgluKey } from '../validation/parts'

import { createRegistryClient } from './registry-client'
import type { Registry } from './registry-list'

const key: IgluKey = { format: 'jsonschema', name: 'button_click', vendor: 'com.acme', version: [1, 0, 0] }

const schema = {
	self: { format: 'jsonschema', name: 'button_click', vendor: 'com.acme', version: '1-0-0' },
	type: 'object',
}

const registry: Registry = { key: 'secret-key', name: 'Acme', source: 'config', url: 'https://acme.test/api' }

const endingOn =
	(finalUrl: string): typeof fetch =>
	() => {
		const response = new Response(JSON.stringify(schema), { status: 200 })

		Object.defineProperty(response, 'url', { value: finalUrl })

		return Promise.resolve(response)
	}

const hangingUntilAborted: typeof fetch = (_input, init) =>
	new Promise((_resolve, reject) => {
		init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
	})

const fetchWith = (fetchImpl: typeof fetch, signal: AbortSignal) =>
	createRegistryClient(fetchImpl).fetchSchema(registry, key, { bypassCache: false, signal })

class ReactNative076Url {
	get host(): string {
		throw new Error('URL.host is not implemented')
	}

	get origin(): string {
		throw new Error('URL.origin is not implemented')
	}
}

afterEach(() => {
	vi.unstubAllGlobals()
})

it('compares origins without the URL class, whose getters throw on React Native 0.76', async () => {
	vi.stubGlobal('URL', ReactNative076Url)

	await expect(fetchWith(endingOn('https://other.example/schemas/x'), new AbortController().signal)).resolves.toEqual({
		kind: 'failed',
		reason: 'redirected to another host: the key may have been sent there',
		redirected: true,
	})

	await expect(fetchWith(endingOn('HTTPS://Acme.test:443/api/x'), new AbortController().signal)).resolves.toEqual({
		kind: 'schema',
		schema,
	})
})

it("forwards the caller's abort without AbortSignal.any, which React Native's abort-controller polyfill lacks", async () => {
	vi.stubGlobal('AbortSignal', {})

	const controller = new AbortController()
	const answer = fetchWith(hangingUntilAborted, controller.signal)

	controller.abort()
	await expect(answer).resolves.toEqual({ kind: 'failed', reason: 'cancelled' })
})
