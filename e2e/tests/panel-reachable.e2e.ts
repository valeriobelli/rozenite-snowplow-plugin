import { test } from '@e2e-dev/mobile'
import { expect } from 'e2e'

import { openPanel } from '../support/open-panel'

test('the panel shows an event tracked in the app', async ({ app, screen }) => {
	// The tracker keeps undelivered events on disk and resends them at launch, where the panel would list them again.
	await app.clearState()
	await app.open()
	await screen.getByTestId('track-valid-event').tap()

	const { close, panel } = await openPanel()

	await expect(panel.getByText('link_click', { exact: true })).toBeVisible({ timeout: 10_000 })
	await close()
})
