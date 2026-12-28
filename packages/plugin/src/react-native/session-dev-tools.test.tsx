// @vitest-environment happy-dom
import type { Channel } from '@rozenite/plugin-bridge'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { mount, settle, waitForSnapshot } from '../test-support/bridge-harness'

import { createSession } from './session'
import { useSessionDevTools } from './session-dev-tools'

interface HostProps {
	channel?: Channel
}

const send = vi.fn<(message: unknown) => void>()

const broken: Channel = {
	close: vi.fn<() => void>(),
	onMessage: () => {
		throw new Error('no transport')
	},
	send,
}

const session = createSession({ fetch: () => Promise.reject(new Error('offline')) })

const Host = ({ channel }: HostProps) => {
	useSessionDevTools(session, channel)

	return <span>app</span>
}

afterEach(() => {
	cleanup()
	Reflect.deleteProperty(globalThis, '__ROZENITE_WEB__')
})

it('stays silent when the bridge cannot be set up', async () => {
	const view = render(<Host channel={broken} />)

	await settle()
	// React unmounts the tree when a hook throws, so the app's own output is the proof.
	expect(view.container.textContent).toBe('app')
	expect(send).not.toHaveBeenCalled()
})

// Rozenite then reads a DevTools dispatcher that does not exist, as under React Native's Jest preset.
it('stays silent where DevTools is missing', async () => {
	Reflect.set(globalThis, '__ROZENITE_WEB__', true)

	const view = render(<Host />)

	await settle()
	expect(view.container.textContent).toBe('app')
})

it('announces itself to the panel once connected', async () => {
	const harness = await mount(session)

	expect(harness.log()).toContainEqual({
		from: 'device',
		message: {
			payload: { pluginId: 'rozenite-snowplow-plugin' },
			pluginId: 'rozenite-snowplow-plugin',
			type: 'plugin-mounted',
		},
	})
})

it('keeps answering from the second mount after the first unmounts', async () => {
	const harness = await mount(session, true)

	harness.unmountFirst()
	harness.reset()

	await expect(waitForSnapshot(harness.panel)).resolves.toMatchObject({ events: [] })
})
