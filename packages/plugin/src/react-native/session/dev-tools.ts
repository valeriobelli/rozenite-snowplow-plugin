import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useEffect, useState } from 'react'

import { PLUGIN_ID } from '../../shared/constants'
import type { SnowplowEventMap } from '../../shared/protocol'
import { connect } from '../bridge/connection'
import { useSnowplowAgentTools } from '../hooks/use-snowplow-agent-tools'

import type { Session } from './session'
import { guard } from './validation'

type Client = RozeniteDevToolsClient<SnowplowEventMap>

const openClientOrNull = async (channel: Channel | undefined): Promise<Client | null> => {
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
			const opened = await openClientOrNull(channel)

			if (!mounted.has('mounted')) {
				return
			}

			setClient(opened)
		}

		void open()

		return () => {
			mounted.delete('mounted')
		}
	}, [channel])

	return client
}

const useMountedAnnouncement = (client: Client | null) =>
	useEffect(() => {
		const timer = setTimeout(() => guard(() => client?.send('plugin-mounted', { pluginId: PLUGIN_ID })), 0)

		return () => {
			clearTimeout(timer)
		}
	}, [client])

export const useSessionDevTools = (session: Session, channel?: Channel): void => {
	const client = useClient(channel)

	useMountedAnnouncement(client)
	useEffect(() => (client === null ? undefined : connect(client, session)), [client, session])
	useSnowplowAgentTools(session)
}
