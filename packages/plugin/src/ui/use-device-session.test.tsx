// @vitest-environment happy-dom
import type { Channel } from '@rozenite/plugin-bridge'
import { connectFakePair } from '@rozenite/testing'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { createSession } from '../react-native/session'
import { useSessionDevTools } from '../react-native/session-dev-tools'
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

// The panel hook against the real device hook, so the two sides cannot drift apart on the wire.
it('talks to the real device hook', async () => {
	const pair = connectFakePair()
	const session = createSession({ fetch: createFakeRegistry().fetch })

	session.wrap({ endpoint: 'https://collector.test', namespace: 'app' }, { registries: [{ name: 'Acme', url: ACME }] })
	render(<App channel={pair.device} session={session} />)

	const result = renderDevice(pair.panel)

	await waitFor(() => expect(result.current.status).toBe('ready'), { timeout: 3000 })
	expect(result.current.trackers.map(({ namespace }) => namespace)).toEqual(['app'])

	session.store.capture('app', selfDescribing('eid-1', 'click', { value: 'x' }))

	await waitFor(() => expect(result.current.events.map(({ eid }) => eid)).toEqual(['eid-1']))
	// The fake registry has no /meta/server, so the app reports the registry as one it cannot test.
	await expect(result.current.testRegistry(`${ACME}/`)).resolves.toEqual({ kind: 'untestable' })
})
