import { beforeEach, expect, it } from 'vitest'

import { IGLU_CENTRAL_URL } from '../../shared/constants'
import type { PanelConfig } from '../../shared/protocol'

import type { RegistryList } from './list'
import { createRegistryList } from './list'

const REDIRECT_WARNING = 'redirected to another host: the key may have been sent there'

let list: RegistryList

beforeEach(() => {
	list = createRegistryList()
})

const urls = () => list.all().map((registry) => registry.url)

it('orders panel, then config in wrap order, then Iglu Central', () => {
	list.addConfig([{ name: 'First', url: 'https://first.test/api' }])
	list.addConfig([{ name: 'Second', url: 'https://second.test/api' }])
	list.setPanelConfig({ keys: {}, registries: [{ name: 'Panel', url: 'https://panel.test/api' }] })

	expect(list.all().map(({ name, source, url }) => ({ name, source, url }))).toEqual([
		{ name: 'Panel', source: 'panel', url: 'https://panel.test/api' },
		{ name: 'First', source: 'config', url: 'https://first.test/api' },
		{ name: 'Second', source: 'config', url: 'https://second.test/api' },
		{ name: 'Iglu Central', source: 'central', url: IGLU_CENTRAL_URL },
	])
})

it('lists only Iglu Central when nothing is configured', () => {
	expect(list.all()).toEqual([{ key: null, name: 'Iglu Central', source: 'central', url: IGLU_CENTRAL_URL }])
})

it('keeps the first of two equal URLs, ignoring a trailing slash', () => {
	list.addConfig([
		{ name: 'Config', url: 'https://a.b/api/' },
		{ name: 'Config again', url: 'https://a.b/api' },
	])

	list.setPanelConfig({
		keys: {},
		registries: [
			{ name: 'Panel', url: 'https://a.b/api' },
			{ name: 'Central copy', url: `${IGLU_CENTRAL_URL}/` },
		],
	})

	expect(list.all().map(({ name, source }) => ({ name, source }))).toEqual([
		{ name: 'Panel', source: 'panel' },
		{ name: 'Central copy', source: 'central' },
	])
})

it('matches a key to its URL only', () => {
	list.addConfig([
		{ name: 'Api', url: 'https://a.b/api' },
		{ name: 'Other', url: 'https://a.b/other' },
	])

	list.setPanelConfig({ keys: { ' https://a.b/api/ ': 'secret' }, registries: [] })

	expect(list.all().map(({ key, url }) => ({ key, url }))).toEqual([
		{ key: 'secret', url: 'https://a.b/api' },
		{ key: null, url: 'https://a.b/other' },
		{ key: null, url: IGLU_CENTRAL_URL },
	])
})

it('reports a change only when the config adds a registry not yet in its config list', () => {
	expect(list.addConfig([{ name: 'A', url: 'https://a.test' }])).toBe(true)
	expect(list.addConfig([{ name: 'A', url: 'https://a.test/' }])).toBe(false)
	expect(list.addConfig([])).toBe(false)
	expect(urls()).toEqual(['https://a.test', IGLU_CENTRAL_URL])
})

it('treats a whitespace key as no key', () => {
	list.setPanelConfig({ keys: { 'https://a.test': '  ' }, registries: [{ name: 'A', url: 'https://a.test' }] })

	expect(list.all()[0]?.key).toBeNull()
	expect(list.views()[0]?.keySet).toBe(false)
})

it('reports no change for the same panel config', () => {
	const config: PanelConfig = {
		keys: { 'https://a.test': 'secret' },
		registries: [{ name: 'A', url: 'https://a.test' }],
	}

	expect(list.setPanelConfig(config)).toBe(true)
	expect(list.setPanelConfig(config)).toBe(false)
	expect(list.setPanelConfig(structuredClone(config))).toBe(false)
	expect(list.setPanelConfig({ ...config, keys: { 'https://a.test': 'other' } })).toBe(true)
	expect(list.setPanelConfig({ ...config, keys: {} })).toBe(true)
	expect(list.setPanelConfig({ keys: {}, registries: [{ name: 'Renamed', url: 'https://a.test' }] })).toBe(true)
})

it('does not keep a reference to the panel config', () => {
	const keys: Record<string, string> = { 'https://a.test': 'secret' }
	const registries = [{ name: 'A', url: 'https://a.test' }]

	list.setPanelConfig({ keys, registries })
	keys['https://a.test'] = 'changed'
	registries.push({ name: 'B', url: 'https://b.test' })

	expect(list.all()[0]).toEqual({ key: 'secret', name: 'A', source: 'panel', url: 'https://a.test' })
	expect(urls()).toEqual(['https://a.test', IGLU_CENTRAL_URL])
})

it('never exposes a key in views', () => {
	list.addConfig([{ name: 'Config', url: 'https://c.test' }])

	list.setPanelConfig({
		keys: { 'https://a.test': 'secret', 'https://c.test': 'secret-config' },
		registries: [{ name: 'A', url: 'https://a.test' }],
	})

	list.markRedirected('https://a.test')

	expect(JSON.stringify(list.views())).not.toContain('secret')

	expect(list.views()).toEqual([
		{ keySet: true, name: 'A', source: 'panel', url: 'https://a.test', warning: REDIRECT_WARNING },
		{ keySet: true, name: 'Config', source: 'config', url: 'https://c.test', warning: null },
		{ keySet: false, name: 'Iglu Central', source: 'central', url: IGLU_CENTRAL_URL, warning: null },
	])
})

it('shows a redirect warning until the key changes', () => {
	const registries = [{ name: 'A', url: 'https://a.test' }]

	list.setPanelConfig({ keys: { 'https://a.test': 'secret' }, registries })
	list.markRedirected('https://a.test/')

	expect(list.views()[0]?.warning).toBe(REDIRECT_WARNING)

	list.setPanelConfig({
		keys: { 'https://a.test': 'secret' },
		registries: [...registries, { name: 'B', url: 'https://b.test' }],
	})

	expect(list.views()[0]?.warning).toBe(REDIRECT_WARNING)

	list.setPanelConfig({ keys: { 'https://a.test': 'new-secret' }, registries })

	expect(list.views()[0]?.warning).toBeNull()
})

it('clears the redirect warning when the key is removed', () => {
	list.setPanelConfig({ keys: { 'https://a.test': 'secret' }, registries: [{ name: 'A', url: 'https://a.test' }] })
	list.markRedirected('https://a.test')
	list.setPanelConfig({ keys: {}, registries: [{ name: 'A', url: 'https://a.test' }] })

	expect(list.views()[0]?.warning).toBeNull()
})

it('ignores a redirect for an unknown URL', () => {
	list.markRedirected('https://unknown.test')
	list.addConfig([{ name: 'Late', url: 'https://unknown.test' }])

	expect(list.views().map((view) => view.warning)).toEqual([null, null])
})

it('keeps using a redirected key, which the user entered for this URL', () => {
	list.setPanelConfig({ keys: { 'https://a.test': 'secret' }, registries: [{ name: 'A', url: 'https://a.test' }] })
	list.markRedirected('https://a.test')

	expect(list.all()[0]?.key).toBe('secret')
})

it('keeps the first key of two spellings of one URL', () => {
	list.setPanelConfig({
		keys: { 'https://a.test': 'first', 'https://a.test/': 'second' },
		registries: [{ name: 'A', url: 'https://a.test' }],
	})

	expect(list.all()[0]?.key).toBe('first')
})

it('keeps the first name when a later config lists a known URL', () => {
	list.addConfig([{ name: 'First', url: 'https://a.test' }])
	list.addConfig([{ name: 'Second', url: 'https://a.test/' }])

	expect(list.all()[0]?.name).toBe('First')
})

it('keeps the central source for Iglu Central whoever lists it, so private vendor names stay off it', () => {
	list.addConfig([{ name: 'Central from config', url: IGLU_CENTRAL_URL }])

	expect(list.all()).toEqual([{ key: null, name: 'Central from config', source: 'central', url: IGLU_CENTRAL_URL }])
})
