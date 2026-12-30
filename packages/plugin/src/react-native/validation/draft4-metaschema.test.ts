import { expect, it } from 'vitest'

import { DRAFT4_METASCHEMA } from './draft4-metaschema'
import { runValidator } from './run-validator'

const JAVA_PATTERN = '^[A-Z]+\\-[0-9]+$'

it('relies on the library checking the regex format as a u-flag JavaScript pattern, which rejects the Java pattern \\-', () =>
	expect(runValidator({ format: 'regex', type: 'string' }, JAVA_PATTERN)).toMatchObject({ kind: 'done', valid: false }))

it('leaves the regex format off pattern, so Java patterns Snowplow accepts pass the metaschema', () =>
	expect(runValidator(DRAFT4_METASCHEMA, { pattern: JAVA_PATTERN })).toMatchObject({ kind: 'done', valid: true }))
