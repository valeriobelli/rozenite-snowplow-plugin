// @vitest-environment happy-dom
import type { Channel } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient, RozeniteChannelProvider, useRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { connectFakePair } from '@rozenite/testing'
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

const quietChannel = (): Channel => ({
	close: vi.fn<() => void>(),
	onMessage: () => ({ remove: vi.fn<() => void>() }),
	send: vi.fn<(message: unknown) => void>(),
})

const session = createSession({ fetch: () => Promise.reject(new Error('offline')) })

const Host = ({ channel }: HostProps) => {
	useSessionDevTools(session, channel)

	return <span>app</span>
}

const RozeniteHookHost = () => {
	useRozeniteDevToolsClient({ pluginId: 'probe' })

	return <span>app</span>
}

afterEach(() => {
	cleanup()
	Reflect.deleteProperty(globalThis, '__ROZENITE_WEB__')
	vi.restoreAllMocks()
})

it('stays silent when the bridge cannot be set up', async () => {
	const view = render(<Host channel={broken} />)

	await settle()
	expect(view.container.textContent).toBe('app')
	expect(send).not.toHaveBeenCalled()
})

it("Rozenite's own client hook rethrows a setup error during render, which unmounts the app", async () => {
	Reflect.set(globalThis, '__ROZENITE_WEB__', true)
	vi.spyOn(console, 'error').mockImplementation(vi.fn<() => void>())

	const view = render(<RozeniteHookHost />)

	await settle()
	expect(view.container.textContent).toBe('')
})

it('stays silent where Rozenite looks for a DevTools dispatcher that is missing', async () => {
	Reflect.set(globalThis, '__ROZENITE_WEB__', true)

	const view = render(<Host />)

	await settle()
	expect(view.container.textContent).toBe('app')
})

it('registers no agent tools when loaded without the Fusebox DevTools dispatcher', async () => {
	expect('__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__' in globalThis).toBe(false)

	const pair = connectFakePair()
	const agent = await getRozeniteDevToolsClient('rozenite-agent', { channel: pair.panel })
	const registered = vi.fn<(payload: unknown) => void>()

	agent.onMessage('register-tool', registered)

	const view = render(
		<RozeniteChannelProvider channel={pair.device}>
			<Host channel={pair.device} />
		</RozeniteChannelProvider>
	)

	await settle()
	expect(view.container.textContent).toBe('app')
	expect(registered).not.toHaveBeenCalled()
})

it("announces itself to the panel once connected, as Rozenite's own client hook does", async () => {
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

it('closing a Rozenite client also closes the channel it was given', async () => {
	const channel = quietChannel()
	const client = await getRozeniteDevToolsClient('probe', { channel })

	client.close()

	expect(channel.close).toHaveBeenCalled()
})

it('leaves the channel every plugin shares open on unmount', async () => {
	const channel = quietChannel()
	const view = render(<Host channel={channel} />)

	await settle()
	view.unmount()
	await settle()

	expect(channel.close).not.toHaveBeenCalled()
})
