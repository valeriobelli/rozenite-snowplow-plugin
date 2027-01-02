import { expect } from 'e2e'

import { MICRO_VERDICT_TIMEOUT, PANEL_TIMEOUT, openAppWithoutEventsQueuedInEarlierRuns } from '../support/open-app'
import { openPanel } from '../support/open-panel'
import { test } from '../support/test'

test('a valid event is Delivered and Valid schema in the panel, and good in Micro', async ({
	app,
	screen,
	services,
}) => {
	await services.micro.reset()
	await openAppWithoutEventsQueuedInEarlierRuns(app)
	await screen.getByTestId('track-valid-event').tap()
	await expect.poll(() => services.micro.good(), MICRO_VERDICT_TIMEOUT).toHaveLength(1)

	const [eid = ''] = await services.micro.good()
	const { close, panel } = await openPanel()

	try {
		await panel.getByText('add_to_cart', { exact: true }).click()

		const details = panel.getByRole('region', 'Event details')

		await expect(details.getByText(eid)).toBeVisible(PANEL_TIMEOUT)
		await expect(details.getByText('Delivered', { exact: true })).toBeVisible()
		await expect(details.getByText('Valid schema', { exact: true }).first()).toBeVisible()
	} finally {
		await close()
	}
})
