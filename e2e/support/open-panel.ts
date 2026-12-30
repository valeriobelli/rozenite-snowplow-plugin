import { launch } from '@e2e-dev/core'
import type { FrameScreen } from '@e2e-dev/web/engine'
import { web } from '@e2e-dev/web/engine'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as Schedule from 'effect/Schedule'
import * as Schema from 'effect/Schema'

import { BUNDLE_ID, METRO_URL } from './app'

export interface PanelSession {
	close: () => Promise<void>
	panel: FrameScreen
}

const decodeTargets = Schema.decodeUnknownResult(
	Schema.Array(Schema.Struct({ appId: Schema.String, deviceName: Schema.String, devtoolsFrontendUrl: Schema.String }))
)

// upstream: https://github.com/facebook/react-native/blob/v0.89.1/packages/react-native/ReactAndroid/src/main/java/com/facebook/react/modules/systeminfo/AndroidInfoHelpers.kt#L50-L56 Android registers as "<model> - <release> - API <level>"; iOS by model only
const ANDROID_DEVICE_NAME = /API \d+$/u

const CONNECTION_POLL_INTERVAL = '500 millis'

const CONNECTION_POLLS = 60

const listTargets = async () => {
	const targets = decodeTargets(await (await fetch(`${METRO_URL}/json/list`)).json())

	if (Result.isFailure(targets)) {
		throw new TypeError(`Unexpected /json/list answer: ${targets.failure.message}`)
	}

	return targets.success
}

const findAndroidFrontendUrl = Effect.flatMap(Effect.promise(listTargets), (targets) => {
	const target = targets.find(({ appId, deviceName }) => appId === BUNDLE_ID && ANDROID_DEVICE_NAME.test(deviceName))

	return target === undefined
		? Effect.fail(new Error(`${BUNDLE_ID} is not connected to Metro from an Android device`))
		: Effect.succeed(target.devtoolsFrontendUrl)
})

const androidFrontendUrl = () =>
	Effect.runPromise(
		Effect.retry(findAndroidFrontendUrl, {
			schedule: Schedule.spaced(CONNECTION_POLL_INTERVAL),
			times: CONNECTION_POLLS,
		})
	)

const dismissRozeniteWelcomeDialog = (rozeniteShell: FrameScreen) => rozeniteShell.getByRole('button', 'Got it').tap()

export const openPanel = async (): Promise<PanelSession> => {
	const frontendUrl = await androidFrontendUrl()
	const host = await launch(web(), { app: { url: METRO_URL } })
	const { app, browser } = await host.newSession()

	await app.open(frontendUrl)

	const rozeniteShell = browser.frameLocator('iframe')

	await dismissRozeniteWelcomeDialog(rozeniteShell)
	await rozeniteShell.getByRole('button', 'Snowplow').tap()

	return { close: () => host.close(), panel: rozeniteShell.frameLocator('iframe[title$=": Snowplow"]') }
}
