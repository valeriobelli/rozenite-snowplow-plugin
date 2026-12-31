import type { RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { connectFakePair } from '@rozenite/testing'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { VirtuosoMockContext } from 'react-virtuoso'
import { vi } from 'vitest'

import { PLUGIN_ID } from '../shared/constants'
import type { SnowplowEventMap } from '../shared/protocol'
import type { PartResult } from '../shared/types'
import Panel from '../ui/panel'

import { PanelChannel, snapshot } from './panel-harness'

type Snapshot = SnowplowEventMap['snowplow:snapshot']

export interface PanelUi {
	device: RozeniteDevToolsClient<SnowplowEventMap>
	sent: () => { kind: string; payload: unknown }[]
}

const PANEL_WIDTH = 800

const PANEL_HEIGHT = 600

const ROW_HEIGHT = 30

const VIRTUOSO_SIZES = { itemHeight: ROW_HEIGHT, viewportHeight: PANEL_HEIGHT }

export const SECOND_TRACKER = { endpoint: 'https://collector.test', eventCount: 1, namespace: 'web', validation: true }

export const SCHEMA = 'iglu:com.acme/add_to_cart/jsonschema/1-0-0'

export const part = (overrides: Partial<PartResult> = {}): PartResult => ({
	errors: [],
	ignoredKeywords: [],
	index: 0,
	kind: 'event',
	schema: SCHEMA,
	state: 'valid',
	...overrides,
})

export const mountPanelUi = async (data: Snapshot = snapshot([])): Promise<PanelUi> => {
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, PANEL_WIDTH, PANEL_HEIGHT))
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(PANEL_WIDTH)
	vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(PANEL_HEIGHT)

	const pair = connectFakePair()
	const device = await getRozeniteDevToolsClient<SnowplowEventMap>(PLUGIN_ID, { channel: pair.device })
	const sent = new Map<number, { kind: string; payload: unknown }>()

	device.onMessage('snowplow:request-snapshot', () => {
		device.send('snowplow:snapshot', data)
	})

	device.onMessage('snowplow:set-config', (payload) => {
		sent.set(sent.size, { kind: 'set-config', payload })
	})

	device.onMessage('snowplow:clear', (payload) => {
		sent.set(sent.size, { kind: 'clear', payload })
	})

	device.onMessage('snowplow:recheck', (payload) => {
		sent.set(sent.size, { kind: 'recheck', payload })
	})

	render(
		<VirtuosoMockContext.Provider value={VIRTUOSO_SIZES}>
			<PanelChannel channel={pair.panel}>
				<Panel />
			</PanelChannel>
		</VirtuosoMockContext.Provider>
	)

	await screen.findByRole('table', { name: 'Events' })

	return { device, sent: () => [...sent.values()] }
}

export const eventTable = () => screen.getByRole('table', { name: 'Events' })

export const eventRows = () =>
	within(eventTable())
		.getAllByRole('row')
		.filter((row) => row.closest('tbody') !== null)

export const eventRow = (name: string) => within(eventTable()).getByRole('row', { name })

export const selectEvent = async (name: string) => {
	fireEvent.click(await within(eventTable()).findByRole('row', { name }))

	return screen.findByRole('region', { name: 'Event details' })
}
