import { expect, it } from 'vitest'

import { PLUGIN_ID, snowplowToolDefinitions, snowplowTools } from '../sdk'

it('describes one read-only, idempotent tool per definition, in the plugin domain', () => {
	expect(Object.keys(snowplowTools)).toStrictEqual(Object.keys(snowplowToolDefinitions))

	expect(
		Object.values(snowplowTools).map(({ domain, idempotent, name, readOnly }) => ({
			domain,
			idempotent,
			name,
			readOnly,
		}))
	).toStrictEqual([
		{ domain: PLUGIN_ID, idempotent: true, name: 'get-event', readOnly: true },
		{ domain: PLUGIN_ID, idempotent: true, name: 'list-events', readOnly: true },
		{ domain: PLUGIN_ID, idempotent: true, name: 'list-trackers', readOnly: true },
	])
})
