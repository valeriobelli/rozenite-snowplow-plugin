import { expect, it } from 'vitest'

import { normalizeUrl } from './registry-url'

it('trims spaces and trailing slashes', () => expect(normalizeUrl('  https://a.b/api// ')).toBe('https://a.b/api'))
