import type { FieldError } from '../../shared/types'

import { toFieldErrors } from './field-errors'
import type { Prepared } from './prepare-schema'
import { runValidator } from './run-validator'

export interface PartValidation {
	errors: FieldError[]
	ignoredKeywords: string[]
	reason?: string
	state: 'invalid' | 'unverifiable' | 'valid'
}

type Ready = Extract<Prepared, { kind: 'ready' }>

const unverifiable = (reason: string, ignoredKeywords: string[]): PartValidation => ({
	errors: [],
	ignoredKeywords,
	reason,
	state: 'unverifiable',
})

const validateReady = (prepared: Ready, data: unknown): PartValidation => {
	const { blocked, emailCheck, ignoredKeywords, schema, unchecked } = prepared

	if (blocked !== null) {
		return unverifiable(`Snowplow checks something here that the plugin cannot: ${blocked}.`, ignoredKeywords)
	}

	const result = runValidator(schema, data)

	if (result.kind === 'unsupported') {
		return unverifiable(result.reason, ignoredKeywords)
	}

	if (!result.valid) {
		return { errors: toFieldErrors(result.errors, data), ignoredKeywords, state: 'invalid' }
	}

	const emailResult = emailCheck === null ? null : runValidator(emailCheck, data)

	if (emailResult !== null && (emailResult.kind === 'unsupported' || !emailResult.valid)) {
		return unverifiable(
			'An email address ends in a domain outside the common ones, which Snowplow may reject.',
			ignoredKeywords
		)
	}

	if (unchecked.length > 0) {
		return unverifiable(`The plugin cannot check ${unchecked.join(', ')}.`, ignoredKeywords)
	}

	return { errors: [], ignoredKeywords, state: 'valid' }
}

export const validateData = (prepared: Prepared, data: unknown): PartValidation => {
	if (prepared.kind === 'invalid-schema') {
		return { errors: [], ignoredKeywords: [], reason: prepared.reason, state: 'invalid' }
	}

	if (prepared.kind === 'unverifiable') {
		return unverifiable(prepared.reason, [])
	}

	try {
		return validateReady(prepared, data)
	} catch (error) {
		return unverifiable(error instanceof Error ? error.message : String(error), prepared.ignoredKeywords)
	}
}
