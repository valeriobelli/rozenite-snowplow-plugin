import * as Effect from 'effect/Effect'
import { expect, it, vi } from 'vitest'

import { CONTEXTS_SCHEMA, UNSTRUCT_EVENT_SCHEMA } from '../../shared/payload-fields'
import type { Resolution, SchemaSource } from '../registry/schema-resolver'

import type { IgluKey } from './parts'
import { validateEvent } from './validate-event'

const uri = (name: string) => `iglu:com.acme/${name}/jsonschema/1-0-0`

const schemaFor = (name: string) => ({
	additionalProperties: false,
	properties: { value: { type: 'string' } },
	required: ['value'],
	self: { format: 'jsonschema', name, vendor: 'com.acme', version: '1-0-0' },
	type: 'object',
})

const found = (name: string): Extract<Resolution, { status: 'found' }> => ({
	registry: 'Acme',
	schema: schemaFor(name),
	status: 'found',
})

const sourceAnsweringByName = (answers: Record<string, Resolution> = {}) => {
	const resolve = vi.fn<SchemaSource['resolve']>((key: IgluKey) => Effect.succeed(answers[key.name] ?? found(key.name)))

	return { resolve }
}

const validate = (payload: Record<string, unknown>, source: SchemaSource) =>
	Effect.runPromise(validateEvent(payload, source))

const entity = (name: string, value: unknown = 'x') => ({ data: { value }, schema: uri(name) })

const structured = (entities?: unknown[]): Record<string, unknown> => ({
	e: 'se',
	eid: '1',
	se_ac: 'add',
	se_ca: 'cart',
	...(entities === undefined ? {} : { co: JSON.stringify({ data: entities, schema: CONTEXTS_SCHEMA }) }),
})

const selfDescribing = (name: string, data: unknown, entities?: unknown[]): Record<string, unknown> => ({
	...structured(entities),
	e: 'ue',
	ue_pr: JSON.stringify({ data: { data, schema: uri(name) }, schema: UNSTRUCT_EVENT_SCHEMA }),
})

const ORDER = ['invalid', 'not-found', 'unverifiable', 'not-checked', 'valid'] as const

const partFor = (state: (typeof ORDER)[number]) => {
	if (state === 'invalid') {
		return entity(state, 5)
	}

	return entity(state)
}

const NOT_FOUND: Resolution = { reason: 'Not found, or private (no key set)', status: 'not-found' }

const answersFor: Record<string, Resolution> = {
	'not-checked': { reason: 'No registry configured for this schema', status: 'not-checked' },
	'not-found': NOT_FOUND,
	unverifiable: { reason: 'Acme: HTTP 500', status: 'unverifiable' },
}

it.each(ORDER.map((state, index) => [state, ORDER.slice(index)] as const))(
	'takes the worst state of its parts: %s',
	async (worst, states) => {
		const result = await validate(structured(states.map(partFor).toReversed()), sourceAnsweringByName(answersFor))

		expect(result).toMatchObject({ kind: 'done', schemaState: worst })
	}
)

it('fills every part result', async () => {
	const result = await validate(
		selfDescribing('click', { value: 5 }, [entity('screen'), entity('missing')]),
		sourceAnsweringByName({ missing: NOT_FOUND })
	)

	expect(result).toEqual({
		entitiesOnly: false,
		kind: 'done',
		parts: [
			{
				errors: [{ path: '/value', received: 5, rule: 'expected string' }],
				ignoredKeywords: [],
				index: 0,
				kind: 'event',
				registry: 'Acme',
				schema: uri('click'),
				state: 'invalid',
			},
			{
				errors: [],
				ignoredKeywords: [],
				index: 0,
				kind: 'entity',
				registry: 'Acme',
				schema: uri('screen'),
				state: 'valid',
			},
			{
				errors: [],
				ignoredKeywords: [],
				index: 1,
				kind: 'entity',
				reason: 'Not found, or private (no key set)',
				schema: uri('missing'),
				state: 'not-found',
			},
		],
		schemaState: 'invalid',
	})
})

it('is no-schema for a structured event without entities', async () =>
	expect(await validate(structured(), sourceAnsweringByName())).toEqual({
		entitiesOnly: false,
		kind: 'done',
		parts: [],
		schemaState: 'no-schema',
	}))

it('is no-schema for a structured event with an empty contexts array', async () =>
	expect(await validate(structured([]), sourceAnsweringByName())).toMatchObject({
		parts: [],
		schemaState: 'no-schema',
	}))

it('sets entitiesOnly for a structured event with valid entities', async () =>
	expect(await validate(structured([entity('screen')]), sourceAnsweringByName())).toMatchObject({
		entitiesOnly: true,
		schemaState: 'valid',
	}))

it('does not set entitiesOnly for a self-describing event', async () =>
	expect(
		await validate(selfDescribing('click', { value: 'x' }, [entity('screen')]), sourceAnsweringByName())
	).toMatchObject({
		entitiesOnly: false,
		schemaState: 'valid',
	}))

it('is invalid for a malformed part without asking a registry', async () => {
	const source = sourceAnsweringByName()
	const result = await validate(structured([{ data: {}, schema: 'iglu:com.acme/x/jsonschema/1-0' }]), source)

	expect(result).toEqual({
		entitiesOnly: true,
		kind: 'done',
		parts: [
			{
				errors: [],
				ignoredKeywords: [],
				index: 0,
				kind: 'entity',
				reason: 'malformed schema reference',
				schema: 'iglu:com.acme/x/jsonschema/1-0',
				state: 'invalid',
			},
		],
		schemaState: 'invalid',
	})

	expect(source.resolve).not.toHaveBeenCalled()
})

it('is invalid when the schema itself is invalid', async () => {
	const broken: Resolution = {
		registry: 'Acme',
		schema: { exclusiveMinimum: 0, minimum: 0, self: schemaFor('broken').self },
		status: 'found',
	}

	const result = await validate(structured([entity('broken')]), sourceAnsweringByName({ broken }))

	expect(result).toMatchObject({
		parts: [{ reason: 'the schema itself is invalid', state: 'invalid' }],
		schemaState: 'invalid',
	})
})

it('is unverifiable when the schema source dies or throws synchronously', async () => {
	const dying = { resolve: () => Effect.die(new Error('boom')) }

	const throwing: SchemaSource = {
		resolve: () => {
			throw new Error('boom')
		},
	}

	expect(await validate(structured([entity('a')]), dying)).toMatchObject({
		parts: [{ state: 'unverifiable' }],
		schemaState: 'unverifiable',
	})

	expect(await validate(structured([entity('a')]), throwing)).toMatchObject({ schemaState: 'unverifiable' })
})

it('is abandoned when any resolution is abandoned', async () =>
	expect(
		await validate(structured([entity('a'), entity('gone')]), sourceAnsweringByName({ gone: { status: 'abandoned' } }))
	).toEqual({ kind: 'abandoned' }))

it('copies validatedWith from a superseding schema', async () => {
	const superseded: Resolution = { ...found('old'), validatedWith: '1-0-1' }

	expect(await validate(structured([entity('old')]), sourceAnsweringByName({ old: superseded }))).toMatchObject({
		parts: [{ state: 'valid', validatedWith: '1-0-1' }],
	})
})

it('is unverifiable, never valid, when the check itself breaks', async () => {
	const breaking = new Proxy<Record<string, unknown>>(
		{},
		{
			get: () => {
				throw new Error('boom')
			},
		}
	)

	expect(await validate(breaking, sourceAnsweringByName())).toEqual({
		entitiesOnly: false,
		kind: 'done',
		parts: [],
		schemaState: 'unverifiable',
	})
})
