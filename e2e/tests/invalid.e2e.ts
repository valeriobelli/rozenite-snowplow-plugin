import { expect } from 'e2e'

import { MICRO_VERDICT_TIMEOUT, PANEL_TIMEOUT, openAppWithoutEventsQueuedInEarlierRuns } from '../support/open-app'
import { openPanel } from '../support/open-panel'
import { test } from '../support/test'

test('an invalid event is Invalid in the panel with its error, and bad in Micro', async ({ app, screen, services }) => {
	await services.micro.reset()
	await openAppWithoutEventsQueuedInEarlierRuns(app)
	await screen.getByTestId('track-invalid-event').tap()
	await expect.poll(() => services.micro.bad(), MICRO_VERDICT_TIMEOUT).toHaveLength(1)

	const [eid = ''] = await services.micro.bad()
	const { close, panel } = await openPanel()

	try {
		await panel.getByText('add_to_cart', { exact: true }).click()

		const details = panel.getByRole('region', 'Event details')

		await expect(details.getByText(eid)).toBeVisible(PANEL_TIMEOUT)
		await expect(details.getByText('Delivered', { exact: true })).toBeVisible()
		await expect(details.getByText('Invalid', { exact: true }).first()).toBeVisible()
		await expect(details.getByText('/quantity', { exact: true })).toBeVisible()
		await expect(details.getByText('expected integer', { exact: true })).toBeVisible()
	} finally {
		await close()
	}
})
