import type { PanelConfig } from '../react-native/registry/registry-list'
import { normalizeUrl } from '../shared/registry-url'

export const EMPTY_CONFIG: PanelConfig = { keys: {}, registries: [] }

const normalizedUniqueRegistries = (registries: PanelConfig['registries']): PanelConfig['registries'] =>
	registries
		.map(({ name, url }) => ({ name, url: normalizeUrl(url) }))
		.filter(({ url }, index, all) => all.findIndex((other) => other.url === url) === index)

const keysOfKnownRegistries = (keys: PanelConfig['keys'], known: ReadonlySet<string>): PanelConfig['keys'] =>
	Object.fromEntries(
		Object.entries(keys)
			.filter(([, key]) => key.trim() !== '')
			.map(([url, key]): [string, string] => [normalizeUrl(url), key])
			.filter(([url], index, all) => known.has(url) && all.findIndex(([other]) => other === url) === index)
	)

export const tidyConfig = (config: PanelConfig, configUrls: string[]): PanelConfig => {
	const registries = normalizedUniqueRegistries(config.registries)
	const known = new Set([...registries.map(({ url }) => url), ...configUrls.map(normalizeUrl)])

	return { keys: keysOfKnownRegistries(config.keys, known), registries }
}
