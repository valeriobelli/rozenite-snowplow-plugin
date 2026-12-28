import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useEffect, useState } from 'react'

import { PLUGIN_ID } from '../shared/constants'
import type { SnowplowEventMap } from '../shared/protocol'

import { connect } from './bridge-connection'
import type { Session } from './session'
import { guard } from './session-validation'
import { useSnowplowAgentTools } from './use-snowplow-agent-tools'

type Client = RozeniteDevToolsClient<SnowplowEventMap>

// Upstream's hook rethrows a setup error during render, for example where there is no DevTools dispatcher, as under
// React Native's Jest preset. Without DevTools the plugin just stays silent.
const openClient = async (channel: Channel | undefined): Promise<Client | null> => {
	try {
		return await getRozeniteDevToolsClient<SnowplowEventMap>(PLUGIN_ID, channel === undefined ? undefined : { channel })
	} catch {
		return null
	}
}

const useClient = (channel: Channel | undefined) => {
	const [client, setClient] = useState<Client | null>(null)

	useEffect(() => {
		const mounted = new Set(['mounted'])

		const open = async () => {
			const opened = await openClient(channel)

			if (!mounted.has('mounted')) {
				return
			}

			setClient(opened)
		}

		void open()

		// The client is never closed: closing it closes the channel every plugin shares.
		return () => {
			mounted.delete('mounted')
		}
	}, [channel])

	return client
}

// The panel asks for a snapshot when it hears this, as upstream's hook sends it: once, a tick after connecting.
const useMountedAnnouncement = (client: Client | null) =>
	useEffect(() => {
		const timer = setTimeout(() => guard(() => client?.send('plugin-mounted', { pluginId: PLUGIN_ID })), 0)

		return () => {
			clearTimeout(timer)
		}
	}, [client])

// Takes the session as an argument, so tests can give each case a fresh one instead of the runtime's, and a channel,
// so they can give it a fake one.
export const useSessionDevTools = (session: Session, channel?: Channel): void => {
	const client = useClient(channel)

	useMountedAnnouncement(client)
	useEffect(() => (client === null ? undefined : connect(client, session)), [client, session])
	useSnowplowAgentTools(session)
}
