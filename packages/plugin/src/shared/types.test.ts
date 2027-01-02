import { expect, it } from 'vitest'

import { eventKey } from './types'

it('keys an event by namespace and eid, in the form agents see in list-events cursors', () =>
	expect(eventKey({ eid: 'e1', namespace: 'app' })).toBe('app:e1'))
