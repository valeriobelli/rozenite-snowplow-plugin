import type { PartResult, SchemaState } from '../../shared/types'
import type { SchemaSource } from '../registry/schema-resolver'

import type { Part } from './parts'
import { extractParts } from './parts'
import { prepareSchema } from './prepare-schema'
import { validateData } from './validate-part'

export type EventValidation =
	| { entitiesOnly: boolean; kind: 'done'; parts: PartResult[]; schemaState: SchemaState }
	| { kind: 'abandoned' }

type OkPart = Extract<Part, { ok: true }>

// No part is ever checking: a part result exists only once its lookup has ended.
const SEVERITY: PartResult['state'][] = ['invalid', 'not-found', 'unverifiable', 'not-checked', 'valid']

const UNEXPECTED = 'unexpected error while checking this part'

const base = (part: Part) => ({ errors: [], ignoredKeywords: [], index: part.index, kind: part.kind, schema: part.uri })

const unverifiablePart = (part: Part): PartResult => ({ ...base(part), reason: UNEXPECTED, state: 'unverifiable' })

const checkOk = async (part: OkPart, source: SchemaSource): Promise<null | PartResult> => {
	const resolution = await source.resolve(part.key)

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

// Null means a reset abandoned the lookup.
const checkPart = (part: Part, source: SchemaSource): Promise<null | PartResult> => {
	if (!part.ok) {
		return Promise.resolve({ ...base(part), reason: part.reason, state: 'invalid' })
	}

	// Started inside then, so a source that throws synchronously still ends as a part result.
	return Promise.resolve()
		.then(() => checkOk(part, source))
		.catch(() => unverifiablePart(part))
}

const worstState = (parts: PartResult[]): SchemaState => {
	if (parts.length === 0) {
		return 'no-schema'
	}

	return SEVERITY.find((state) => parts.some((part) => part.state === state)) ?? 'unverifiable'
}

const isPartResult = (result: null | PartResult): result is PartResult => result !== null

const check = async (payload: Record<string, unknown>, source: SchemaSource): Promise<EventValidation> => {
	const results = await Promise.all(extractParts(payload).map((part) => checkPart(part, source)))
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

export const validateEvent = async (
	payload: Record<string, unknown>,
	source: SchemaSource
): Promise<EventValidation> => {
	try {
		return await check(payload, source)
	} catch {
		// Never valid when the check itself broke.
		return { entitiesOnly: false, kind: 'done', parts: [], schemaState: 'unverifiable' }
	}
}
