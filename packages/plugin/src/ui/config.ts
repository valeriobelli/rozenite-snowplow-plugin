import type { PanelConfig } from '../react-native/registry/registry-list'
import { normalizeUrl } from '../shared/registry-url'

export const EMPTY_CONFIG: PanelConfig = { keys: {}, registries: [] }

// The app normalises URLs the same way, so two spellings of one registry never coexist in storage.
// Keys are kept only for registries the panel lists or the app's config declares: a removed registry takes its key with it.
export const tidyConfig = (config: PanelConfig, configUrls: string[]): PanelConfig => {
	const registries = config.registries
		.map(({ name, url }) => ({ name, url: normalizeUrl(url) }))
		.filter(({ url }, index, all) => all.findIndex((other) => other.url === url) === index)
	const known = new Set([...registries.map(({ url }) => url), ...configUrls.map(normalizeUrl)])
	const keys = Object.entries(config.keys)
		.filter(([, key]) => key.trim() !== '')
		.map(([url, key]): [string, string] => [normalizeUrl(url), key])
		.filter(([url], index, all) => known.has(url) && all.findIndex(([other]) => other === url) === index)

	return { keys: Object.fromEntries(keys), registries }
}
