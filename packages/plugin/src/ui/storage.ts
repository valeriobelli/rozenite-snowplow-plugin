import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import type { PanelConfig } from '../react-native/registry/registry-list'

import { EMPTY_CONFIG, tidyConfig } from './config'

export interface PanelStorage {
	load: () => PanelConfig
	// Returns what was stored, after normalising URLs and dropping orphan keys.
	save: (config: PanelConfig, configUrls: string[]) => PanelConfig
}

const REGISTRIES_KEY = 'rozenite-snowplow-plugin:registries'

const KEYS_KEY = 'rozenite-snowplow-plugin:keys'

const decodeStoredRegistries = Schema.decodeUnknownOption(
	Schema.fromJsonString(Schema.mutable(Schema.Array(Schema.Struct({ name: Schema.String, url: Schema.String }))))
)

const decodeStoredKeys = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)))

// Storage can be missing, blocked by the browser or full; any of these leaves the panel working from memory.
const attempt = <T>(run: () => T, fallback: T): T => {
	try {
		return run()
	} catch {
		return fallback
	}
}

const read = <T>(storage: () => Storage, key: string, decode: (raw: unknown) => Option.Option<T>, fallback: T) =>
	attempt(() => Option.getOrElse(decode(storage().getItem(key)), () => fallback), fallback)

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
				keys: read(session, KEYS_KEY, decodeStoredKeys, EMPTY_CONFIG.keys),
				registries: read(local, REGISTRIES_KEY, decodeStoredRegistries, EMPTY_CONFIG.registries),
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
