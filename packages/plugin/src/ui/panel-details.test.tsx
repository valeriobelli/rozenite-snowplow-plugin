// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { CONTEXTS_SCHEMA, UNSTRUCT_EVENT_SCHEMA } from '../shared/payload-fields'
import { event, snapshot } from '../test-support/panel-harness'
import { eventRow, mountPanelUi, part, SCHEMA, selectEvent } from '../test-support/panel-ui-harness'

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
	localStorage.clear()
	sessionStorage.clear()
})

const follows = (first: Element, second: Element) =>
	first.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING

const tooltipText = () => document.querySelector('[data-slot="tooltip-content"]')?.textContent

const expectTruncatedWithTooltip = async (details: HTMLElement, value: string) => {
	const text = within(details).getByText(value)

	expect(text.className).toMatch(/\btruncate\b/u)

	fireEvent.pointerEnter(text)
	fireEvent.mouseEnter(text)
	fireEvent.focus(text)

	await waitFor(() => expect(tooltipText()).toBe(value))

	fireEvent.pointerLeave(text)
	fireEvent.mouseLeave(text)
	fireEvent.blur(text)
}

it('shows path, broken rule and received value of each error first, rule above value', async () => {
	const errors = [
		{ path: '/price', received: '12.90', rule: 'type: expected number' },
		{ path: '/sku', received: 'ab-1', rule: 'pattern: ^[A-Z]{2}-[0-9]+$' },
	]

	await mountPanelUi(snapshot([event('a', { name: 'add_to_cart', parts: [part({ errors, state: 'invalid' })] })]))

	const details = await selectEvent('add_to_cart')
	const heading = within(details).getByText('2 schema errors')

	expect(follows(heading, within(details).getByText('Schema'))).toBe(true)
	expect(follows(heading, within(details).getByText('/price'))).toBe(true)

	const rule = within(details).getByText('type: expected number')
	const value = within(details).getByText('received "12.90"')

	expect(rule.parentElement).toBe(value.parentElement)
	expect(rule.parentElement?.dataset.slot).toBe('column')
	expect(follows(rule, value)).toBe(true)
	expect(follows(within(details).getByText('/price'), rule)).toBe(true)
	expect(within(details).getByText('received "ab-1"')).toBeTruthy()

	await expectTruncatedWithTooltip(details, 'pattern: ^[A-Z]{2}-[0-9]+$')
})

it('truncates the schema URI, HTTP outcome and event ID, and shows the full value in a tooltip', async () => {
	const eid = '9c3e7a10-4b5d-4e6f-8a9b-0c1d2e3f4a5b'

	await mountPanelUi(
		snapshot([event(eid, { http: { message: 'OK', status: 200 }, name: 'add_to_cart', parts: [part()] })])
	)

	const details = await selectEvent('add_to_cart')

	await expectTruncatedWithTooltip(details, SCHEMA)
	await expectTruncatedWithTooltip(details, '200 OK')
	await expectTruncatedWithTooltip(details, eid)
	expect(within(details).getByRole('button', { name: 'Copy event ID' })).toBeTruthy()
})

it('shows the registry and "validated with 1-0-1" for a valid part', async () => {
	await mountPanelUi(
		snapshot([
			event('a', {
				name: 'add_to_cart',
				parts: [part({ registry: 'Acme dev', validatedWith: '1-0-1' })],
				schemaState: 'valid',
			}),
		])
	)

	const details = await selectEvent('add_to_cart')

	expect(within(details).getByText(/Acme dev/u).textContent).toMatch(/validated with 1-0-1/u)
})

it('shows "Entities valid" for a structured event', async () => {
	await mountPanelUi(
		snapshot([
			event('a', {
				entitiesOnly: true,
				name: 'struct',
				parts: [part({ kind: 'entity', schema: 'iglu:com.acme/user/jsonschema/1-0-0' })],
				schemaState: 'valid',
			}),
		])
	)

	await waitFor(() => expect(within(eventRow('struct')).getByText('Entities valid')).toBeTruthy())

	const details = await selectEvent('struct')

	expect(within(details).getByText('Entities valid')).toBeTruthy()
})

it('shows how many events are still checking or not checked when there are no problems', async () => {
	await mountPanelUi(
		snapshot([
			event('a', { name: 'one', schemaState: 'checking' }),
			event('b', { name: 'two', schemaState: 'not-checked' }),
			event('c', { delivery: 'delivered', name: 'three', schemaState: 'valid' }),
		])
	)

	await screen.findByText('three')
	fireEvent.click(screen.getByText('Problems only'))

	expect(await screen.findByText('No problems')).toBeTruthy()
	expect(screen.getByText(/1 still checking, 1 not checked/u)).toBeTruthy()
	expect(screen.queryByText('three')).toBeNull()
})

it('links "Not checked" to the README recipe', async () => {
	await mountPanelUi(
		snapshot([
			event('a', {
				name: 'custom',
				parts: [part({ schema: 'iglu:com.acme/custom/jsonschema/1-0-0', state: 'not-checked' })],
				schemaState: 'not-checked',
			}),
		])
	)

	const details = await selectEvent('custom')
	const link = within(details).getByRole('link', { name: /check custom events/u })

	expect(link.getAttribute('href')).toBe(
		'https://github.com/valeriobelli/rozenite-snowplow-plugin/tree/main/packages/plugin#validation-is-optional'
	)

	expect(link.getAttribute('target')).toBe('_blank')
})

it('shows the event data, its entities and the raw payload in tabs', async () => {
	const payload = {
		co: JSON.stringify({
			data: [{ data: { id: 'user-1' }, schema: 'iglu:com.acme/user/jsonschema/1-0-0' }],
			schema: CONTEXTS_SCHEMA,
		}),
		e: 'ue',
		ue_pr: JSON.stringify({ data: { data: { sku: 'AB-1' }, schema: SCHEMA }, schema: UNSTRUCT_EVENT_SCHEMA }),
	}

	await mountPanelUi(snapshot([event('a', { name: 'add_to_cart', payload })]))

	const details = await selectEvent('add_to_cart')

	expect(within(details).getByRole('tab', { name: 'Event' })).toBeTruthy()

	fireEvent.click(within(details).getByRole('tab', { name: 'Entities (1)' }))
	expect(await within(details).findByText(/user-1/u)).toBeTruthy()

	fireEvent.click(within(details).getByRole('tab', { name: 'Raw' }))
	expect(await within(details).findByText(/"e": "ue"/u)).toBeTruthy()
})

it('warns that exports can contain personal data', async () => {
	const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:events')

	vi.spyOn(URL, 'revokeObjectURL').mockReturnValue()
	vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue()
	await mountPanelUi(snapshot([event('a', { name: 'add_to_cart' })]))
	await screen.findByText('add_to_cart')

	fireEvent.click(screen.getByRole('button', { name: 'Export' }))

	const dialog = await screen.findByRole('dialog', { name: 'Export 1 event' })

	expect(within(dialog).getByText(/can contain personal data/u)).toBeTruthy()

	fireEvent.click(within(dialog).getByRole('button', { name: 'Download' }))

	await waitFor(() => expect(createObjectUrl).toHaveBeenCalledWith(expect.any(Blob)))
	expect(await screen.findByText('Exported 1 event')).toBeTruthy()
})
