// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { event, snapshot, TRACKER } from '../test-support/panel-harness'
import {
	eventRow,
	eventRows,
	eventTable,
	mountPanelUi,
	SECOND_TRACKER,
	selectEvent,
} from '../test-support/panel-ui-harness'

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
	localStorage.clear()
	sessionStorage.clear()
})

const columnHeaders = () => within(eventTable()).getAllByRole('columnheader')

const badgesIn = (element: HTMLElement) => [...element.querySelectorAll<HTMLElement>('[data-slot="badge"]')]

const SELECTION_DOT = 'td:first-child > [data-slot="row"] > [data-slot="indicator-dot"]'

const rowsWithDot = () => eventRows().map((row) => row.querySelector(SELECTION_DOT) !== null)

it('lists events newest first with their two states', async () => {
	await mountPanelUi(
		snapshot([
			event('b', { delivery: 'delivered', name: 'second', schemaState: 'valid', timestamp: 2 }),
			event('a', { delivery: 'queued', name: 'first', schemaState: 'invalid', timestamp: 1 }),
		])
	)

	await screen.findByText('second')

	expect(eventRows().map((row) => row.getAttribute('aria-label'))).toEqual(['second', 'first'])
	expect(badgesIn(eventRow('second')).map(({ textContent }) => textContent)).toEqual(['Valid schema', 'Delivered'])
	expect(badgesIn(eventRow('first')).map(({ textContent }) => textContent)).toEqual(['Invalid', 'Queued'])
})

it('orders the list columns as marker, time, name, schema, delivery', async () => {
	await mountPanelUi(snapshot([event('a')]))

	expect(columnHeaders().map(({ textContent }) => textContent)).toEqual(['', 'Time', 'Name', 'Schema', 'Delivery'])
	expect(within(eventTable()).queryByRole('columnheader', { name: 'Tracker' })).toBeNull()
})

it('splits the panel 60/40 and gives the list columns their fixed sizes', async () => {
	await mountPanelUi(snapshot([event('a')]))

	await waitFor(() =>
		expect(document.querySelector('[data-slot="split-handle"]')?.getAttribute('aria-valuenow')).toBe('60')
	)

	expect(columnHeaders().map(({ style }) => style.width)).toEqual(['20px', '84px', '120px', '150px', '100px'])
	expect(columnHeaders()[0]?.querySelector('[data-slot="column-resize-handle"]')).toBeNull()
})

it('shows the tracker namespace inside the name cell when more than one tracker is registered', async () => {
	const { device } = await mountPanelUi({
		...snapshot([event('a', { name: 'click', namespace: 'app' })]),
		trackers: [TRACKER, SECOND_TRACKER],
	})

	await waitFor(() => expect(within(eventRow('click')).getByText('app')).toBeTruthy())

	device.send('snowplow:snapshot', snapshot([event('a', { name: 'click', namespace: 'app' })]))

	await waitFor(() => expect(within(eventRow('click')).queryByText('app')).toBeNull())
})

it('labels retrying "Retrying" in the list and "Waiting for retry" in the details', async () => {
	await mountPanelUi(snapshot([event('a', { delivery: 'retrying', name: 'search' })]))

	expect(await within(eventTable()).findByText('Retrying')).toBeTruthy()

	const details = await selectEvent('search')

	expect(within(details).getByText('Waiting for retry')).toBeTruthy()
	expect(within(details).queryByText('Retrying')).toBeNull()
})

it('marks the selected event with a dot in the first column', async () => {
	await mountPanelUi(snapshot([event('a', { name: 'first' }), event('b', { name: 'second' })]))

	await screen.findByText('second')

	expect(rowsWithDot()).toEqual([false, false])

	await selectEvent('second')

	await waitFor(() => expect(rowsWithDot()).toEqual([false, true]))

	expect([...eventRow('second').querySelectorAll(SELECTION_DOT)].map(({ className }) => className)).toEqual([
		expect.stringMatching(/\bsize-/u),
	])
})

it('uses a green tone only for valid schemas and delivered events', async () => {
	await mountPanelUi(
		snapshot([
			event('a', { delivery: 'delivered', name: 'one', schemaState: 'valid' }),
			event('b', { delivery: 'queued', name: 'two', schemaState: 'checking' }),
			event('c', { delivery: 'retrying', name: 'three', schemaState: 'not-found' }),
			event('d', { delivery: 'failed', name: 'four', schemaState: 'unverifiable' }),
			event('e', { delivery: 'delivered', name: 'five', schemaState: 'not-checked' }),
			event('f', { delivery: 'delivered', name: 'six', schemaState: 'no-schema' }),
			event('g', { delivery: 'delivered', entitiesOnly: true, name: 'seven', schemaState: 'invalid' }),
		])
	)

	await screen.findByText('seven')

	const badges = badgesIn(eventTable())

	const textsWhere = (green: boolean) =>
		badges.filter(({ className }) => className.includes('success') === green).map(({ textContent }) => textContent)

	expect(textsWhere(true)).toEqual(['Valid schema', 'Delivered', 'Delivered', 'Delivered', 'Delivered'])

	expect(textsWhere(false)).toEqual([
		'Checking',
		'Queued',
		'Schema not found',
		'Retrying',
		'Unverifiable',
		'Failed',
		'Not checked',
		'No schema',
		'Invalid',
	])
})

it('hides the schema column, Registries and Recheck when validation is off', async () => {
	await mountPanelUi({
		...snapshot([event('a', { name: 'click', schemaState: null })]),
		registries: [],
		trackers: [{ ...TRACKER, validation: false }],
		validation: false,
	})

	await screen.findByText('click')

	expect(columnHeaders().map(({ textContent }) => textContent)).toEqual(['', 'Time', 'Name', 'Delivery'])
	expect(screen.queryByRole('button', { name: 'Registries' })).toBeNull()
	expect(screen.queryByRole('button', { name: 'Recheck' })).toBeNull()
	expect(screen.getByRole('button', { name: 'Export' })).toBeTruthy()
	expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy()
})

it('clears the events after a confirmation and rechecks without one', async () => {
	const { sent } = await mountPanelUi(snapshot([event('a', { name: 'click' })]))

	fireEvent.click(screen.getByRole('button', { name: 'Recheck' }))
	fireEvent.click(screen.getByRole('button', { name: 'Clear' }))

	fireEvent.click(await screen.findByRole('button', { name: 'Clear events' }))

	await waitFor(() => expect(sent().map(({ kind }) => kind)).toEqual(['recheck', 'clear']))
})
