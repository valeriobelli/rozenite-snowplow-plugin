import { paginateArray } from '@rozenite/agent-bridge'
import type { Channel } from '@rozenite/plugin-bridge'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { useMemo } from 'react'

import type { EventRow, ListEventsArgs } from '../../shared/agent-tools'
import { ARGS_OPTIONS, getEventArgs, listEventsArgs, snowplowToolDefinitions } from '../../shared/agent-tools'
import type { CapturedEvent } from '../../shared/types'
import { eventKey } from '../../shared/types'
import type { PluginAgentTool } from '../bridge/agent-tools'
import { usePluginAgentTools } from '../bridge/agent-tools'
import { useIsOldestMount } from '../bridge/oldest-mount'
import type { Session } from '../session/session'

const decodeArgsOrReject = <S extends Schema.Decoder<unknown>>(schema: S, raw: unknown): Promise<S['Type']> => {
	const args = Schema.decodeUnknownResult(schema, ARGS_OPTIONS)(raw)

	return Result.isFailure(args) ? Promise.reject(new TypeError(args.failure.message)) : Promise.resolve(args.success)
}

const toRow = ({ delivery, eid, name, namespace, schemaState, timestamp }: CapturedEvent): EventRow => ({
	delivery,
	eid,
	name,
	namespace,
	schemaState,
	timestamp,
})

const matches =
	({ delivery, name, namespace, schemaState }: ListEventsArgs) =>
	(event: CapturedEvent) =>
		(delivery === undefined || event.delivery === delivery) &&
		(name === undefined || event.name === name) &&
		(namespace === undefined || event.namespace === namespace) &&
		(schemaState === undefined || event.schemaState === schemaState)

const listEvents = async (session: Session, raw: unknown) => {
	const { cursor, limit, ...filters } = await decodeArgsOrReject(listEventsArgs, raw ?? {})
	const rows = session.store.events().filter(matches(filters)).map(toRow)

	return paginateArray(rows, {
		cursor,
		keyOf: eventKey,
		limit,
		scope: JSON.stringify([filters.delivery, filters.name, filters.namespace, filters.schemaState]),
	})
}

const getEvent = async (session: Session, raw: unknown) => {
	const { eid, namespace } = await decodeArgsOrReject(getEventArgs, raw)
	const event = session.store.events().find((candidate) => candidate.namespace === namespace && candidate.eid === eid)

	if (event === undefined) {
		throw new Error(`No event "${eid}" in tracker "${namespace}".`)
	}

	return event
}

const agentToolsFor = (session: Session): readonly PluginAgentTool[] => [
	{ handler: (raw) => listEvents(session, raw), tool: snowplowToolDefinitions.listEvents },
	{ handler: (raw) => getEvent(session, raw), tool: snowplowToolDefinitions.getEvent },
	{ handler: () => Promise.resolve(session.store.trackers()), tool: snowplowToolDefinitions.listTrackers },
]

const useAgentTools = (session: Session, channel?: Channel): void => {
	const enabled = useIsOldestMount(session)
	const tools = useMemo(() => agentToolsFor(session), [session])

	usePluginAgentTools(tools, enabled, channel)
}

const useNoAgentTools = (_session: Session, _channel?: Channel): void => undefined

// upstream: https://github.com/facebook/react-native/blob/v0.89.1/packages/react-native/src/private/setup/setUpDefaultReactNativeEnvironment.js#L28-L30 InitializeCore installs the DevTools dispatcher before the app's modules load
const HAS_DEVTOOLS_DISPATCHER = '__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__' in globalThis

export const useSnowplowAgentTools: (session: Session, channel?: Channel) => void = HAS_DEVTOOLS_DISPATCHER
	? useAgentTools
	: useNoAgentTools
