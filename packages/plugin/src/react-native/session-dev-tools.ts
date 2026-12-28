import { useRozeniteDevToolsClient } from '@rozenite/plugin-bridge'
import { useEffect } from 'react'

import { PLUGIN_ID } from '../shared/constants'
import type { SnowplowEventMap } from '../shared/protocol'

import { connect } from './bridge-connection'
import type { Session } from './session'
import { useSnowplowAgentTools } from './use-snowplow-agent-tools'

// Takes the session as an argument, so tests can give each case a fresh one instead of the runtime's.
export const useSessionDevTools = (session: Session): void => {
	const client = useRozeniteDevToolsClient<SnowplowEventMap>({ pluginId: PLUGIN_ID })

	useEffect(() => (client === null ? undefined : connect(client, session)), [client, session])
	useSnowplowAgentTools(session)
}
