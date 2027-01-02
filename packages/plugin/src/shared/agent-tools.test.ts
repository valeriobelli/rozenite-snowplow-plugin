import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import { expect, it } from 'vitest'

import { ARGS_OPTIONS, getEventArgs, listEventsArgs, snowplowToolDefinitions } from './agent-tools'

const MISSPELT_FILTER = { nmae: 'click' }

it('rejects a misspelt list-events filter instead of ignoring it and listing every event', () => {
	expect(Option.isNone(Schema.decodeUnknownOption(listEventsArgs, ARGS_OPTIONS)(MISSPELT_FILTER))).toBe(true)
	expect(Option.isSome(Schema.decodeUnknownOption(listEventsArgs)(MISSPELT_FILTER))).toBe(true)
})

it('advertises the same rejection of unknown keys that the arguments are parsed with', () => {
	expect(snowplowToolDefinitions.listEvents.inputSchema).toMatchObject({ additionalProperties: false })

	expect(snowplowToolDefinitions.getEvent.inputSchema).toEqual({
		additionalProperties: false,
		properties: {
			eid: { description: 'an event id, as returned by list-events', type: 'string' },
			namespace: { description: 'a tracker namespace, as returned by list-trackers', type: 'string' },
		},
		required: ['eid', 'namespace'],
		type: 'object',
	})
})

it('gets draft 2020-12 documents without definitions from Effect, so the advertised JSON Schema 7 loses nothing', () => {
	const documents = [listEventsArgs, getEventArgs].map((args) => Schema.toJsonSchemaDocument(args, ARGS_OPTIONS))

	expect(documents.map(({ definitions, dialect }) => ({ definitions, dialect }))).toEqual([
		{ definitions: {}, dialect: 'draft-2020-12' },
		{ definitions: {}, dialect: 'draft-2020-12' },
	])
})

it('writes the list-trackers schema by hand, because an empty Effect struct rejects a call with no arguments', () => {
	// oxlint-disable-next-line unicorn/no-useless-undefined
	expect(Option.isNone(Schema.decodeUnknownOption(Schema.Struct({}))(undefined))).toBe(true)

	expect(snowplowToolDefinitions.listTrackers.inputSchema).toEqual({
		additionalProperties: false,
		properties: {},
		type: 'object',
	})
})
