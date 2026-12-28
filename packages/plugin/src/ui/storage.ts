import { type } from 'arktype'

import type { PanelConfig } from '../react-native/registry/registry-list'

import { EMPTY_CONFIG, tidyConfig } from './config'

export interface PanelStorage {
	load: () => PanelConfig
	// Returns what was stored, after normalising URLs and dropping orphan keys.
	save: (config: PanelConfig, configUrls: string[]) => PanelConfig
}

const REGISTRIES_KEY = 'rozenite-snowplow-plugin:registries'

const KEYS_KEY = 'rozenite-snowplow-plugin:keys'

const StoredRegistries = type('string.json.parse').to(type({ name: 'string', url: 'string' }).array())

const StoredKeys = type('string.json.parse').to('Record<string, string>')

// Storage can be missing, blocked by the browser or full; any of these leaves the panel working from memory.
const attempt = <T>(run: () => T, fallback: T): T => {
	try {
		return run()
	} catch {
		return fallback
	}
}

const read = <T>(storage: () => Storage, key: string, decode: (raw: unknown) => T | type.errors, fallback: T) =>
	attempt(() => {
		const decoded = decode(storage().getItem(key))

		return decoded instanceof type.errors ? fallback : decoded
	}, fallback)

const write = (storage: () => Storage, key: string, value: unknown) =>
	attempt(() => {
		storage().setItem(key, JSON.stringify(value))
	}, null)

export const createPanelStorage = (local: () => Storage, session: () => Storage): PanelStorage => {
	// A Map holds the one current config, because state cannot use let. Once set, memory wins over storage,
	// so a write that failed is not undone by reading the older stored value.
	const memory = new Map<'config', PanelConfig>()

	return {
		load: () =>
			memory.get('config') ?? {
				keys: read(session, KEYS_KEY, StoredKeys, EMPTY_CONFIG.keys),
				registries: read(local, REGISTRIES_KEY, StoredRegistries, EMPTY_CONFIG.registries),
			},
		save: (config, configUrls) => {
			const tidy = tidyConfig(config, configUrls)

			memory.set('config', tidy)
			write(local, REGISTRIES_KEY, tidy.registries)
			// Keys go to sessionStorage only: localStorage is shared by every project behind the same Metro address.
			write(session, KEYS_KEY, tidy.keys)

			return tidy
		},
	}
}
