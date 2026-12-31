import { test } from '@e2e-dev/mobile'
import { expect } from 'e2e'

import { openPanel } from '../support/open-panel'

interface ResettableApp {
	clearState: () => Promise<void>
}

const dropEventsTheTrackerQueuedInEarlierRuns = (app: ResettableApp) => app.clearState()

test('the panel shows an event tracked in the app', async ({ app, screen }) => {
	await dropEventsTheTrackerQueuedInEarlierRuns(app)
	await app.open()
	await screen.getByTestId('track-valid-event').tap()

	const { close, panel } = await openPanel()

	await expect(panel.getByText('add_to_cart', { exact: true })).toBeVisible({ timeout: 10_000 })
	await close()
})
