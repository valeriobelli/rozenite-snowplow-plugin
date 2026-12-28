import type { DevToolsOptions, TrackerConfig } from './capture/with-snowplow-dev-tools'
import type { Session } from './session'
import { createSession } from './session'

// A Map holds the single session because the lint rules forbid reassigning a variable.
const sessions = new Map<'session', Session>()

// Created on first use, so importing the entry costs nothing until the app wraps a tracker.
export const getSession = (): Session => {
	const existing = sessions.get('session')

	if (existing !== undefined) {
		return existing
	}

	// Looked up on each call, so a fetch the app patches or polyfills later is the one used.
	const session = createSession({ fetch: (input, init) => fetch(input, init) })

	sessions.set('session', session)

	return session
}

export const withSnowplowDevTools = <C extends TrackerConfig>(config: C, options?: DevToolsOptions): C =>
	getSession().wrap(config, options)
