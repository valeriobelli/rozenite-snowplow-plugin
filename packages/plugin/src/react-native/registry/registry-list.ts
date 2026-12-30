import { IGLU_CENTRAL_URL } from '../../shared/constants'
import { normalizeUrl } from '../../shared/registry-url'

export interface PanelConfig {
	keys: Record<string, string>
	registries: RegistryEntry[]
}

export interface Registry {
	key: null | string
	name: string
	source: 'central' | 'config' | 'panel'
	url: string
}

interface RegistryView {
	keySet: boolean
	name: string
	source: Registry['source']
	url: string
	warning: null | string
}

export interface RegistryList {
	addConfig: (registries: RegistryEntry[]) => boolean
	all: () => Registry[]
	markRedirected: (url: string) => void
	setPanelConfig: (config: PanelConfig) => boolean
	views: () => RegistryView[]
}

interface RegistryEntry {
	name: string
	url: string
}

interface Panel {
	keyByUrl: Map<string, string>
	registries: RegistryEntry[]
}

const CENTRAL: RegistryEntry = { name: 'Iglu Central', url: IGLU_CENTRAL_URL }

const REDIRECT_WARNING = 'redirected to another host: the key may have been sent there'

const normalizeEntry = ({ name, url }: RegistryEntry): RegistryEntry => ({ name, url: normalizeUrl(url) })

const normalizePanel = (config: PanelConfig): Panel => {
	const keys = Object.entries(config.keys)
		.filter(([, key]) => key.trim() !== '')
		.map(([url, key]): [string, string] => [normalizeUrl(url), key])
		.filter(([url], index, entries) => entries.findIndex(([other]) => other === url) === index)

	return { keyByUrl: new Map(keys), registries: config.registries.map(normalizeEntry) }
}

const keyEntries = (keys: Map<string, string>) => [...keys.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

const samePanel = (a: Panel, b: Panel) =>
	JSON.stringify([a.registries, keyEntries(a.keyByUrl)]) === JSON.stringify([b.registries, keyEntries(b.keyByUrl)])

const EMPTY_PANEL: Panel = { keyByUrl: new Map(), registries: [] }

interface State {
	config: Map<string, RegistryEntry>
	panel: Map<'current', Panel>
	redirected: Set<string>
}

const currentPanel = (state: State) => state.panel.get('current') ?? EMPTY_PANEL

const sourceKeepingCentral = ({ source, url }: Pick<Registry, 'source' | 'url'>): Registry['source'] =>
	url === IGLU_CENTRAL_URL ? 'central' : source

const listAll = (state: State): Registry[] => {
	const { keyByUrl, registries } = currentPanel(state)

	const sourced = [
		...registries.map((entry) => ({ ...entry, source: 'panel' as const })),
		...[...state.config.values()].map((entry) => ({ ...entry, source: 'config' as const })),
		{ ...CENTRAL, source: 'central' as const },
	]

	return sourced
		.filter(({ url }, index) => sourced.findIndex((other) => other.url === url) === index)
		.map((entry) => ({
			...entry,
			key: keyByUrl.get(entry.url) ?? null,
			source: sourceKeepingCentral(entry),
		}))
}

const addConfigTo = (state: State, registries: RegistryEntry[]) => {
	const entries = registries.map(normalizeEntry)

	const added = entries.filter(
		({ url }, index) => !state.config.has(url) && entries.findIndex((other) => other.url === url) === index
	)

	added.forEach((entry) => {
		state.config.set(entry.url, entry)
	})

	return added.length > 0
}

const setPanelConfigOf = (state: State, next: PanelConfig) => {
	const previous = currentPanel(state)
	const normalized = normalizePanel(next)

	if (samePanel(previous, normalized)) {
		return false
	}

	const urlsWhoseKeyChanged = [...state.redirected].filter(
		(url) => previous.keyByUrl.get(url) !== normalized.keyByUrl.get(url)
	)

	urlsWhoseKeyChanged.forEach((url) => {
		state.redirected.delete(url)
	})

	state.panel.set('current', normalized)

	return true
}

const markRedirectedIn = (state: State, url: string) => {
	const normalized = normalizeUrl(url)

	if (!listAll(state).some((registry) => registry.url === normalized)) {
		return
	}

	state.redirected.add(normalized)
}

const viewsOf = (state: State): RegistryView[] =>
	listAll(state).map(({ key, name, source, url }) => ({
		keySet: key !== null,
		name,
		source,
		url,
		warning: state.redirected.has(url) ? REDIRECT_WARNING : null,
	}))

export const createRegistryList = (): RegistryList => {
	const state: State = { config: new Map(), panel: new Map(), redirected: new Set() }

	return {
		addConfig: (registries) => addConfigTo(state, registries),
		all: () => listAll(state),
		markRedirected: (url) => {
			markRedirectedIn(state, url)
		},
		setPanelConfig: (config) => setPanelConfigOf(state, config),
		views: () => viewsOf(state),
	}
}
