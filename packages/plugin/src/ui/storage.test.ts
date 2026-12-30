import { beforeEach, expect, it } from 'vitest'

import { createPanelStorage } from './storage'

const REGISTRIES = 'rozenite-snowplow-plugin:registries'

const KEYS = 'rozenite-snowplow-plugin:keys'

const memoryStorage = (): Storage => {
	const items = new Map<string, string>()

	return {
		clear: () => items.clear(),
		getItem: (key) => items.get(key) ?? null,
		key: (index) => [...items.keys()][index] ?? null,
		get length() {
			return items.size
		},
		removeItem: (key) => {
			items.delete(key)
		},
		setItem: (key, value) => {
			items.set(key, value)
		},
	}
}

const throwing = (): Storage => {
	throw new Error('SecurityError')
}

const throwingMethods = (): Storage => {
	const storage = memoryStorage()

	storage.getItem = () => {
		throw new Error('denied')
	}

	storage.setItem = () => {
		throw new Error('QuotaExceededError')
	}

	return storage
}

const storedKeys = (storage: Storage): unknown => JSON.parse(storage.getItem(KEYS) ?? 'null')

let local: Storage
let session: Storage

beforeEach(() => {
	local = memoryStorage()
	session = memoryStorage()
})

it('puts registries in localStorage and keys in sessionStorage only', () => {
	const storage = createPanelStorage(
		() => local,
		() => session
	)

	storage.save({ keys: { 'https://a.b/api': 'secret' }, registries: [{ name: 'A', url: 'https://a.b/api' }] }, [])

	expect(JSON.stringify([local.getItem(REGISTRIES), local.getItem(KEYS), local.length])).not.toContain('secret')
	expect(local.getItem(KEYS)).toBeNull()
	expect(session.getItem(REGISTRIES)).toBeNull()
	expect(storedKeys(session)).toEqual({ 'https://a.b/api': 'secret' })

	const reloaded = createPanelStorage(
		() => local,
		() => session
	)

	expect(reloaded.load()).toEqual({
		keys: { 'https://a.b/api': 'secret' },
		registries: [{ name: 'A', url: 'https://a.b/api' }],
	})
})

it('drops a key whose registry was removed, unless a config registry has the same URL', () => {
	const storage = createPanelStorage(
		() => local,
		() => session
	)

	const saved = storage.save(
		{
			keys: { 'https://config.b/': 'kept', 'https://gone.b': 'dropped', ' https://panel.b// ': 'panel' },
			registries: [{ name: 'Panel', url: 'https://panel.b/' }],
		},
		['https://config.b']
	)

	expect(saved).toEqual({
		keys: { 'https://config.b': 'kept', 'https://panel.b': 'panel' },
		registries: [{ name: 'Panel', url: 'https://panel.b' }],
	})

	expect(storedKeys(session)).toEqual(saved.keys)
})

it('stores one spelling of each URL and no blank keys', () => {
	const storage = createPanelStorage(
		() => local,
		() => session
	)

	expect(
		storage.save(
			{
				keys: { 'https://a.b': ' ', 'https://c.d/': 'first', 'https://c.d//': 'second' },
				registries: [
					{ name: 'A', url: 'https://a.b/' },
					{ name: 'A again', url: ' https://a.b' },
					{ name: 'C', url: 'https://c.d' },
				],
			},
			[]
		)
	).toEqual({
		keys: { 'https://c.d': 'first' },
		registries: [
			{ name: 'A', url: 'https://a.b' },
			{ name: 'C', url: 'https://c.d' },
		],
	})
})

it('ignores invalid stored content', () => {
	local.setItem(REGISTRIES, '{not json')
	session.setItem(KEYS, JSON.stringify({ 'https://a.b': 42 }))

	expect(
		createPanelStorage(
			() => local,
			() => session
		).load()
	).toEqual({ keys: {}, registries: [] })

	local.setItem(REGISTRIES, JSON.stringify([{ name: 'A' }]))

	expect(
		createPanelStorage(
			() => local,
			() => session
		).load()
	).toEqual({ keys: {}, registries: [] })
})

it('works from memory when storage throws', () => {
	const config = { keys: { 'https://a.b': 'secret' }, registries: [{ name: 'A', url: 'https://a.b' }] }

	const getters = createPanelStorage(throwing, throwing)

	expect(getters.load()).toEqual({ keys: {}, registries: [] })
	expect(getters.save(config, [])).toEqual(config)
	expect(getters.load()).toEqual(config)

	const methods = createPanelStorage(throwingMethods, throwingMethods)

	expect(methods.load()).toEqual({ keys: {}, registries: [] })
	expect(methods.save(config, [])).toEqual(config)
	expect(methods.load()).toEqual(config)
})
