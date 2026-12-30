import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import type { PanelConfig } from '../react-native/registry/registry-list'

import { EMPTY_CONFIG, tidyConfig } from './config'

export interface PanelStorage {
	load: () => PanelConfig
	save: (config: PanelConfig, configUrls: string[]) => PanelConfig
}

const REGISTRIES_KEY = 'rozenite-snowplow-plugin:registries'

const KEYS_KEY = 'rozenite-snowplow-plugin:keys'

const decodeStoredRegistries = Schema.decodeUnknownOption(
	Schema.fromJsonString(Schema.mutable(Schema.Array(Schema.Struct({ name: Schema.String, url: Schema.String }))))
)

const decodeStoredKeys = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)))

const ignoringStorageErrors = <T>(run: () => T, fallback: T): T => {
	try {
		return run()
	} catch {
		return fallback
	}
}

const read = <T>(storage: () => Storage, key: string, decode: (raw: unknown) => Option.Option<T>, fallback: T) =>
	ignoringStorageErrors(() => Option.getOrElse(decode(storage().getItem(key)), () => fallback), fallback)

const write = (storage: () => Storage, key: string, value: unknown) =>
	ignoringStorageErrors(() => {
		storage().setItem(key, JSON.stringify(value))
	}, null)

export const createPanelStorage = (local: () => Storage, session: () => Storage): PanelStorage => {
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
			write(session, KEYS_KEY, tidy.keys)

			return tidy
		},
	}
}
