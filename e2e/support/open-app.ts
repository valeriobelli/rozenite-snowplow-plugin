interface ResettableApp {
	clearState: () => Promise<void>
	open: () => Promise<void>
}

export const openAppWithoutEventsQueuedInEarlierRuns = async (app: ResettableApp) => {
	await app.clearState()
	await app.open()
}

export const MICRO_VERDICT_TIMEOUT = { timeout: 20_000 }

export const PANEL_TIMEOUT = { timeout: 15_000 }
