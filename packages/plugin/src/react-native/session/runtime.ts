import type { DevToolsOptions, TrackerConfig } from '../capture/with-snowplow-dev-tools'

import type { Session } from './session'
import { createSession } from './session'

const sessions = new Map<'session', Session>()

const fetchFromCurrentGlobal: typeof fetch = (input, init) => fetch(input, init)

export const getSession = (): Session => {
	const existing = sessions.get('session')

	if (existing !== undefined) {
		return existing
	}

	const session = createSession({ fetch: fetchFromCurrentGlobal })

	sessions.set('session', session)

	return session
}

export const withSnowplowDevTools = <C extends TrackerConfig>(config: C, options?: DevToolsOptions): C =>
	getSession().wrap(config, options)
