import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { getRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useEffect } from 'react'

import { PLUGIN_ID } from '../../shared/constants'
import type { SnowplowEventMap } from '../../shared/protocol'
import { connect } from '../bridge/connection'
import { useClient } from '../bridge/use-client'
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

const useMountedAnnouncement = (client: Client | null) =>
	useEffect(() => {
		const timer = setTimeout(() => guard(() => client?.send('plugin-mounted', { pluginId: PLUGIN_ID })), 0)

		return () => {
			clearTimeout(timer)
		}
	}, [client])

export const useSessionDevTools = (session: Session, channel?: Channel): void => {
	const client = useClient(openClientOrNull, channel)

	useMountedAnnouncement(client)
	useEffect(() => (client === null ? undefined : connect(client, session)), [client, session])
	useSnowplowAgentTools(session, channel)
}
