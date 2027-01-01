import * as Effect from 'effect/Effect'
import { afterEach, expect, it, vi } from 'vitest'

import type { IgluKey } from '../validation/parts'

import { createRegistryClient } from './client'
import type { Registry } from './list'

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

const fetchWith = (fetchImpl: typeof fetch, signal?: AbortSignal) =>
	Effect.runPromise(createRegistryClient(fetchImpl).fetchSchema(registry, key, { bypassCache: false }), { signal })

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

	await expect(fetchWith(endingOn('https://other.example/schemas/x'))).resolves.toEqual({
		kind: 'failed',
		reason: 'redirected to another host: the key may have been sent there',
		redirected: true,
	})

	await expect(fetchWith(endingOn('HTTPS://Acme.test:443/api/x'))).resolves.toEqual({ kind: 'schema', schema })
})

it("aborts the request when interrupted, without AbortSignal.any, which React Native's abort-controller polyfill lacks", async () => {
	vi.stubGlobal('AbortSignal', {})

	const stub = vi.fn<typeof fetch>(hangingUntilAborted)
	const controller = new AbortController()
	const answer = fetchWith(stub, controller.signal)

	controller.abort()
	await expect(answer).rejects.toThrow('All fibers interrupted without error')
	expect(stub.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
})
