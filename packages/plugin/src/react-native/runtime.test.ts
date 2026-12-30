import { afterEach, expect, it, vi } from 'vitest'

const ACME = 'https://iglu.example.com'

afterEach(() => {
	vi.unstubAllGlobals()
})

it('keeps one session for every call', async () => {
	vi.resetModules()

	const { getSession } = await import('./runtime')

	expect(getSession()).toBe(getSession())
})

it('fetches through a global fetch the app patches or polyfills after the session exists', async () => {
	vi.resetModules()

	const { getSession } = await import('./runtime')
	const session = getSession()
	const patchedFetch = vi.fn<typeof fetch>(() => Promise.reject(new Error('offline')))

	vi.stubGlobal('fetch', patchedFetch)
	session.wrap({ endpoint: 'https://collector.test', namespace: 'app' }, { registries: [{ name: 'Acme', url: ACME }] })
	await session.testRegistry(ACME)

	expect(patchedFetch).toHaveBeenCalled()
})
