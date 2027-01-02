import { expect, it } from 'vitest'

import { createPanelStorage } from './storage'

const OLDER_REGISTRIES = JSON.stringify([{ name: 'Old', url: 'https://old.test' }])

const ignore = (): void => {}

const fullStorage = (stored: string): Storage => ({
	clear: ignore,
	getItem: () => stored,
	key: () => null,
	length: 1,
	removeItem: ignore,
	setItem: () => {
		throw new Error('QuotaExceededError')
	},
})

it('keeps the saved config when the write fails, instead of reading back the older stored one', () => {
	const config = { keys: { 'https://new.test': 'key' }, registries: [{ name: 'New', url: 'https://new.test' }] }

	const storage = createPanelStorage(
		() => fullStorage(OLDER_REGISTRIES),
		() => fullStorage('{}')
	)

	expect(storage.load().registries).toEqual([{ name: 'Old', url: 'https://old.test' }])

	storage.save(config, [])

	expect(storage.load()).toEqual(config)
})
