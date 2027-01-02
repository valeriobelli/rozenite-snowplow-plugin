import type { Channel, RozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useEffect } from 'react'

import { PLUGIN_ID } from '../../shared/constants'
import type { SnowplowEventMap } from '../../shared/protocol'
import { connect } from '../bridge/connection'
import { openClientOrNull, useClient } from '../bridge/use-client'
import { guard } from '../errors/guard'
import { useSnowplowAgentTools } from '../hooks/use-snowplow-agent-tools'

import type { Session } from './session'

type Client = RozeniteDevToolsClient<SnowplowEventMap>

const openSnowplowClient = openClientOrNull<SnowplowEventMap>(PLUGIN_ID)

const useMountedAnnouncement = (client: Client | null) =>
	useEffect(() => {
		const timer = setTimeout(() => guard(() => client?.send('plugin-mounted', { pluginId: PLUGIN_ID })), 0)

		return () => {
			clearTimeout(timer)
		}
	}, [client])

export const useSessionDevTools = (session: Session, channel?: Channel): void => {
	const client = useClient(openSnowplowClient, channel)

	useMountedAnnouncement(client)
	useEffect(() => (client === null ? undefined : connect(client, session)), [client, session])
	useSnowplowAgentTools(session, channel)
}
