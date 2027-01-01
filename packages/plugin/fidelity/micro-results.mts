import * as Schema from 'effect/Schema'

import resultsJson from './micro-results.json' with { type: 'json' }

const verdict = Schema.Struct({ messages: Schema.Array(Schema.String), verdict: Schema.Literals(['bad', 'good']) })

export type Verdict = typeof verdict.Type

export const microResults = Schema.decodeUnknownSync(Schema.Record(Schema.String, verdict))(resultsJson)
