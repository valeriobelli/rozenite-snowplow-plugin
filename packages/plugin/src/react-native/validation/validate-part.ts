import type { FieldError } from '../../shared/types'

import { toFieldErrors } from './field-errors'
import type { Prepared } from './prepare-schema'
import { runValidator } from './run-validator'
import type { RawError, RunResult } from './run-validator'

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

// An error only one email run reports may come from an uncommon email ending, which Snowplow judges by its own list.
// Falls back to every error so an invalid part always names at least one.
const agreedErrors = (errors: RawError[], emailResult: null | RunResult): RawError[] => {
	if (emailResult?.kind !== 'done') {
		return errors
	}

	const emailLocations = new Set(emailResult.errors.map((error) => error.keywordLocation))

	const agreed = errors.filter((error) => emailLocations.has(error.keywordLocation))

	return agreed.length > 0 ? agreed : errors
}

const validateReady = (prepared: Ready, data: unknown): PartValidation => {
	const { blocked, emailCheck, ignoredKeywords, schema, unchecked } = prepared

	if (blocked !== null) {
		return unverifiable(`The plugin cannot check ${blocked}.`, ignoredKeywords)
	}

	const result = runValidator(schema, data)

	if (result.kind === 'unsupported') {
		return unverifiable(result.reason, ignoredKeywords)
	}

	const emailResult = emailCheck === null ? null : runValidator(emailCheck, data)

	if (emailResult?.kind === 'unsupported') {
		return unverifiable(emailResult.reason, ignoredKeywords)
	}

	// Under not, oneOf or anyOf an uncommon ending can flip the verdict either way, so any difference counts.
	if (emailResult !== null && emailResult.valid !== result.valid) {
		return unverifiable(
			'An email address ends in a domain outside the common ones, and Snowplow checks the ending against its own list.',
			ignoredKeywords
		)
	}

	if (!result.valid) {
		return { errors: toFieldErrors(agreedErrors(result.errors, emailResult), data), ignoredKeywords, state: 'invalid' }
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
