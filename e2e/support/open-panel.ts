import { launch } from '@e2e-dev/core'
import type { FrameScreen } from '@e2e-dev/web/engine'
import { web } from '@e2e-dev/web/engine'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

import { BUNDLE_ID, METRO_URL } from './app'

export interface PanelSession {
	close: () => Promise<void>
	// Queries answer from inside the Snowplow panel's iframe.
	panel: FrameScreen
}

const decodeTargets = Schema.decodeUnknownResult(
	Schema.Array(Schema.Struct({ appId: Schema.String, deviceName: Schema.String, devtoolsFrontendUrl: Schema.String }))
)

// React Native names an Android device "<model> - <release> - API <level>"; an iOS simulator by its model only. The
// same bundle id can be connected from both at once.
const ANDROID_DEVICE = /API \d+$/u

const androidFrontendUrl = async () => {
	const targets = decodeTargets(await (await fetch(`${METRO_URL}/json/list`)).json())

	if (Result.isFailure(targets)) {
		throw new TypeError(`Unexpected /json/list answer: ${targets.failure.message}`)
	}

	const target = targets.success.find(({ appId, deviceName }) => appId === BUNDLE_ID && ANDROID_DEVICE.test(deviceName))

	if (target === undefined) {
		throw new Error(`${BUNDLE_ID} is not connected to Metro from an Android device`)
	}

	// Rozenite rewrites it to /rozenite/rn_fusebox.html.
	return target.devtoolsFrontendUrl
}

// Opens React Native DevTools for the example app in Chromium and selects the Snowplow panel. e2e's screen queries do
// not enter iframes, so the panel is reached through two frames: Rozenite's shell, then the panel inside it.
export const openPanel = async (): Promise<PanelSession> => {
	const frontendUrl = await androidFrontendUrl()
	const host = await launch(web(), { app: { url: METRO_URL } })
	const { app, browser } = await host.newSession()

	await app.open(frontendUrl)

	const shell = browser.frameLocator('iframe')

	// Every run starts from a fresh browser profile, so Rozenite shows its welcome dialog over the sidebar.
	await shell.getByRole('button', 'Got it').tap()
	await shell.getByRole('button', 'Snowplow').tap()

	return { close: () => host.close(), panel: shell.frameLocator('iframe[title$=": Snowplow"]') }
}
