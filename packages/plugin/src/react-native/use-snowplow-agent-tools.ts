import { paginateArray, useRozenitePluginAgentTool } from '@rozenite/agent-bridge'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

import type { EventRow, ListEventsArgs } from '../shared/agent-tools'
import { ARGS_OPTIONS, getEventArgs, listEventsArgs, snowplowToolDefinitions } from '../shared/agent-tools'
import { PLUGIN_ID } from '../shared/constants'
import type { CapturedEvent } from '../shared/types'

import { useIsOldestMount } from './oldest-mount'
import type { Session } from './session'

// The bridge passes arguments through unchecked, and a rejection is how it reports a failed call to the agent.
const parse = <S extends Schema.Decoder<unknown>>(schema: S, raw: unknown): Promise<S['Type']> => {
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
	const { cursor, limit, ...filters } = await parse(listEventsArgs, raw ?? {})
	const rows = session.store.events().filter(matches(filters)).map(toRow)

	// Keyed by event rather than offset, so events captured between pages neither repeat nor skip rows.
	return paginateArray(rows, {
		cursor,
		keyOf: ({ eid, namespace }) => `${namespace}:${eid}`,
		limit,
		scope: JSON.stringify([filters.delivery, filters.name, filters.namespace, filters.schemaState]),
	})
}

const getEvent = async (session: Session, raw: unknown) => {
	const { eid, namespace } = await parse(getEventArgs, raw)
	const event = session.store.events().find((candidate) => candidate.namespace === namespace && candidate.eid === eid)

	if (event === undefined) {
		throw new Error(`No event "${eid}" in tracker "${namespace}".`)
	}

	return event
}

// Only the oldest mount registers, so a second mount neither answers each call twice nor unregisters the tools.
const useAgentTools = (session: Session): void => {
	const enabled = useIsOldestMount(session)

	useRozenitePluginAgentTool({
		enabled,
		handler: (raw) => listEvents(session, raw),
		pluginId: PLUGIN_ID,
		tool: snowplowToolDefinitions.listEvents,
	})

	useRozenitePluginAgentTool({
		enabled,
		handler: (raw) => getEvent(session, raw),
		pluginId: PLUGIN_ID,
		tool: snowplowToolDefinitions.getEvent,
	})

	useRozenitePluginAgentTool({
		enabled,
		handler: () => Promise.resolve(session.store.trackers()),
		pluginId: PLUGIN_ID,
		tool: snowplowToolDefinitions.listTrackers,
	})
}

const useNoAgentTools = (_session: Session): void => undefined

// Upstream's hook rethrows a setup error during render, which would reach the app, and setup fails wherever the Fusebox
// dispatcher that carries every DevTools channel is missing, as under React Native's Jest preset. The dispatcher is
// installed before the app's modules run, so checking once at load is enough.
export const useSnowplowAgentTools: (session: Session) => void =
	'__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__' in globalThis ? useAgentTools : useNoAgentTools
