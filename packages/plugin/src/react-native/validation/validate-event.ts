import * as Effect from 'effect/Effect'

import type { PartResult, SchemaState } from '../../shared/types'
import type { Resolution, SchemaSource } from '../registry/schema-resolver'

import type { Part } from './parts'
import { extractParts } from './parts'
import { prepareSchema } from './prepare-schema'
import { validateData } from './validate-part'

export type EventValidation =
	| { entitiesOnly: boolean; kind: 'done'; parts: PartResult[]; schemaState: SchemaState }
	| { kind: 'abandoned' }

type OkPart = Extract<Part, { ok: true }>

type AbandonedByReset = null

type EndedLookupState = Exclude<PartResult['state'], 'checking'>

const SEVERITY: EndedLookupState[] = ['invalid', 'not-found', 'unverifiable', 'not-checked', 'valid']

const UNEXPECTED = 'unexpected error while checking this part'

const base = (part: Part) => ({ errors: [], ignoredKeywords: [], index: part.index, kind: part.kind, schema: part.uri })

const unverifiablePart = (part: Part): PartResult => ({ ...base(part), reason: UNEXPECTED, state: 'unverifiable' })

const partResultOf = (part: OkPart, resolution: Resolution): AbandonedByReset | PartResult => {
	if (resolution.status === 'abandoned') {
		return null
	}

	if (resolution.status !== 'found') {
		return { ...base(part), reason: resolution.reason, state: resolution.status }
	}

	const { errors, ignoredKeywords, reason, state } = validateData(prepareSchema(resolution.schema), part.data)
	const { registry, validatedWith } = resolution

	return {
		...base(part),
		errors,
		ignoredKeywords,
		registry,
		state,
		...(reason === undefined ? {} : { reason }),
		...(validatedWith === undefined ? {} : { validatedWith }),
	}
}

const checkPart = (part: Part, source: SchemaSource): Effect.Effect<AbandonedByReset | PartResult> => {
	if (!part.ok) {
		return Effect.succeed({ ...base(part), reason: part.reason, state: 'invalid' })
	}

	return Effect.suspend(() =>
		Effect.map(source.resolve(part.key), (resolution) => partResultOf(part, resolution))
	).pipe(Effect.catchCause(() => Effect.succeed(unverifiablePart(part))))
}

const worstState = (parts: PartResult[]): SchemaState => {
	if (parts.length === 0) {
		return 'no-schema'
	}

	return SEVERITY.find((state) => parts.some((part) => part.state === state)) ?? 'unverifiable'
}

const isPartResult = (result: AbandonedByReset | PartResult): result is PartResult => result !== null

const validationOf = (results: (AbandonedByReset | PartResult)[]): EventValidation => {
	const parts = results.filter(isPartResult)

	if (parts.length !== results.length) {
		return { kind: 'abandoned' }
	}

	return {
		entitiesOnly: parts.length > 0 && parts.every((part) => part.kind === 'entity'),
		kind: 'done',
		parts,
		schemaState: worstState(parts),
	}
}

export const validateEvent = (payload: Record<string, unknown>, source: SchemaSource): Effect.Effect<EventValidation> =>
	Effect.suspend(() =>
		Effect.map(
			Effect.forEach(extractParts(payload), (part) => checkPart(part, source), { concurrency: 'unbounded' }),
			validationOf
		)
	).pipe(
		Effect.catchCause(() =>
			Effect.succeed<EventValidation>({ entitiesOnly: false, kind: 'done', parts: [], schemaState: 'unverifiable' })
		)
	)
