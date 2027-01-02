// @vitest-environment happy-dom
import type { Channel } from '@rozenite/plugin-bridge'
import { connectFakePair } from '@rozenite/testing'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { useSessionDevTools } from '../react-native/session/dev-tools'
import { createSession } from '../react-native/session/session'
import { ACME, createFakeRegistry, selfDescribing } from '../test-support/fake-registry'
import { renderDevice } from '../test-support/panel-harness'

interface AppProps {
	channel: Channel
	session: ReturnType<typeof createSession>
}

const App = ({ channel, session }: AppProps) => {
	useSessionDevTools(session, channel)

	return null
}

afterEach(() => {
	cleanup()
	localStorage.clear()
	sessionStorage.clear()
})

it('talks to the real device hook, so the panel and the app cannot drift apart on the wire', async () => {
	const pair = connectFakePair()
	const registryWithoutMetaServer = createFakeRegistry()
	const session = createSession({ fetch: registryWithoutMetaServer.fetch })

	session.wrap({ endpoint: 'https://collector.test', namespace: 'app' }, { registries: [{ name: 'Acme', url: ACME }] })
	render(<App channel={pair.device} session={session} />)

	const result = renderDevice(pair.panel)

	await waitFor(() => expect(result.current.status).toBe('ready'), { timeout: 3000 })
	expect(result.current.trackers.map(({ namespace }) => namespace)).toEqual(['app'])

	session.store.capture('app', selfDescribing('eid-1', 'click', { value: 'x' }))

	await waitFor(() => expect(result.current.events.map(({ eid }) => eid)).toEqual(['eid-1']))
	await expect(result.current.testRegistry(`${ACME}/`)).resolves.toEqual({ kind: 'untestable' })
})
