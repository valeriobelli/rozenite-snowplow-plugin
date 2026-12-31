import { expect } from 'e2e'

import { MICRO_VERDICT_TIMEOUT, PANEL_TIMEOUT, openAppWithoutEventsQueuedInEarlierRuns } from '../support/open-app'
import { openPanel } from '../support/open-panel'
import { test } from '../support/test'

test('an event whose schema has a remote $ref is Unverifiable, never Valid schema', async ({
	app,
	screen,
	services,
}) => {
	await services.micro.reset()
	await openAppWithoutEventsQueuedInEarlierRuns(app)
	await screen.getByTestId('track-remote-ref-event').tap()

	await expect
		.poll(async () => [...(await services.micro.good()), ...(await services.micro.bad())], MICRO_VERDICT_TIMEOUT)
		.toHaveLength(1)

	const verdict = (await services.micro.good()).length === 1 ? 'good' : 'bad'

	process.stdout.write(`Micro's verdict on the remote $ref event: ${verdict}\n`)

	const { close, panel } = await openPanel()

	try {
		const row = panel.getByRole('row').filter({ hasText: 'remote_ref' })

		await expect(row.getByText('Unverifiable', { exact: true })).toBeVisible(PANEL_TIMEOUT)
		await expect(row.getByText('Valid schema', { exact: true })).toHaveCount(0)
	} finally {
		await close()
	}
})
