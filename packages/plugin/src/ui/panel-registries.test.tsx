// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { RegistryView } from '../shared/protocol'
import { CONFIG_REGISTRY, snapshot } from '../test-support/panel-harness'
import { mountPanelUi } from '../test-support/panel-ui-harness'

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
	localStorage.clear()
	sessionStorage.clear()
})

const PANEL_REGISTRY = {
	keySet: false,
	name: 'Panel',
	source: 'panel' as const,
	url: 'https://panel.test',
	warning: null,
}

const CENTRAL_REGISTRY = {
	keySet: false,
	name: 'Iglu Central',
	source: 'central' as const,
	url: 'https://iglucentral.com',
	warning: null,
}

const withRegistries = (registries: RegistryView[]) => ({
	...snapshot([]),
	registries,
})

const storePanelRegistry = () =>
	localStorage.setItem(
		'rozenite-snowplow-plugin:registries',
		JSON.stringify([{ name: PANEL_REGISTRY.name, url: PANEL_REGISTRY.url }])
	)

const openRegistries = async () => {
	fireEvent.click(await screen.findByRole('button', { name: 'Registries' }))

	return screen.findByRole('dialog', { name: 'Registries' })
}

const registryCard = (dialog: HTMLElement, name: string) => within(dialog).getByRole('region', { name })

it('shows config registries as read-only', async () => {
	storePanelRegistry()
	await mountPanelUi(withRegistries([PANEL_REGISTRY, CONFIG_REGISTRY, CENTRAL_REGISTRY]))

	const dialog = await openRegistries()
	const config = registryCard(dialog, 'Config')

	expect(within(config).getByText('read-only')).toBeTruthy()
	expect(within(config).queryByRole('button', { name: 'Remove' })).toBeNull()
	expect(within(registryCard(dialog, 'Iglu Central')).getByText('read-only')).toBeTruthy()
	expect(within(registryCard(dialog, 'Panel')).queryByText('read-only')).toBeNull()
	expect(within(registryCard(dialog, 'Panel')).getByRole('button', { name: 'Remove' })).toBeTruthy()
})

it('shows "key cannot be tested here" for an untestable registry', async () => {
	storePanelRegistry()

	const { device } = await mountPanelUi(withRegistries([PANEL_REGISTRY]))

	device.onMessage('snowplow:test-registry', ({ requestId }) => {
		device.send('snowplow:test-registry-result', { requestId, result: { kind: 'untestable' } })
	})

	const dialog = await openRegistries()

	fireEvent.click(within(registryCard(dialog, 'Panel')).getByRole('button', { name: 'Test connection' }))

	expect(await within(registryCard(dialog, 'Panel')).findByText('key cannot be tested here')).toBeTruthy()
})

it('warns next to a registry that redirected with a key', async () => {
	const warning = 'redirected to another host: the key may have been sent there'

	await mountPanelUi(withRegistries([{ ...CONFIG_REGISTRY, keySet: true, warning }]))

	const dialog = await openRegistries()

	expect(within(registryCard(dialog, 'Config')).getByText(warning)).toBeTruthy()
})

it('never renders a stored key', async () => {
	storePanelRegistry()
	sessionStorage.setItem('rozenite-snowplow-plugin:keys', JSON.stringify({ [PANEL_REGISTRY.url]: 'secret' }))
	await mountPanelUi(withRegistries([{ ...PANEL_REGISTRY, keySet: true }]))

	const dialog = await openRegistries()
	const card = registryCard(dialog, 'Panel')
	const key = within(card).getByLabelText('Key')

	expect(key.getAttribute('type')).toBe('password')
	expect(key).toHaveProperty('value', '')
	expect(within(card).getByText('key set')).toBeTruthy()
	expect(document.body.innerHTML).not.toContain('secret')
})

it('removes a panel registry together with its key', async () => {
	storePanelRegistry()
	sessionStorage.setItem('rozenite-snowplow-plugin:keys', JSON.stringify({ [PANEL_REGISTRY.url]: 'secret' }))

	const { sent } = await mountPanelUi(withRegistries([{ ...PANEL_REGISTRY, keySet: true }]))
	const dialog = await openRegistries()

	fireEvent.click(within(registryCard(dialog, 'Panel')).getByRole('button', { name: 'Remove' }))

	await waitFor(() => expect(sent().map(({ payload }) => payload)).toEqual([{ keys: {}, registries: [] }]))
})

it('adds a registry, then sets and removes a key', async () => {
	const { sent } = await mountPanelUi(withRegistries([CONFIG_REGISTRY]))
	const dialog = await openRegistries()

	fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Acme' } })
	fireEvent.change(within(dialog).getByLabelText('URL'), { target: { value: 'https://acme.test/ ' } })
	fireEvent.click(within(dialog).getByRole('button', { name: 'Add registry' }))

	const config = registryCard(dialog, 'Config')

	fireEvent.change(within(config).getByLabelText('Key'), { target: { value: 'typed' } })
	fireEvent.click(within(config).getByRole('button', { name: 'Set key' }))

	await waitFor(() => expect(within(config).getByLabelText('Key')).toHaveProperty('value', ''))
	fireEvent.click(within(config).getByRole('button', { name: 'Remove key' }))

	await waitFor(() =>
		expect(sent().map(({ payload }) => payload)).toEqual([
			{ keys: {}, registries: [{ name: 'Acme', url: 'https://acme.test' }] },
			{ keys: { 'https://config.test': 'typed' }, registries: [{ name: 'Acme', url: 'https://acme.test' }] },
			{ keys: {}, registries: [{ name: 'Acme', url: 'https://acme.test' }] },
		])
	)
})
