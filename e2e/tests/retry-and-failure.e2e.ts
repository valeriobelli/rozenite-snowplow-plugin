import { expect } from 'e2e'

import { PANEL_TIMEOUT, openAppWithoutEventsQueuedInEarlierRuns } from '../support/open-app'
import { openPanel } from '../support/open-panel'
import { test } from '../support/test'

test('an event the collector rejects with 500 is Retrying, then Failed after a 400', async ({
	app,
	screen,
	services,
}) => {
	await services.fakeCollector.setStatus(500)
	await openAppWithoutEventsQueuedInEarlierRuns(app)
	await screen.getByTestId('track-flaky-event').tap()

	const { close, panel } = await openPanel()

	try {
		await expect(panel.getByText('Retrying', { exact: true })).toBeVisible(PANEL_TIMEOUT)
		await services.fakeCollector.setStatus(400)
		await screen.getByTestId('track-flaky-event').tap()
		await expect(panel.getByText('Failed', { exact: true })).toHaveCount(2, PANEL_TIMEOUT)
		await expect(panel.getByText('Retrying', { exact: true })).toHaveCount(0)
	} finally {
		await close()
	}
})
