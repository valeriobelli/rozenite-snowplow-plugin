import { expect, it } from 'vitest'

import packageJson from '../../package.json'

import { DEFAULT_MAX_EVENTS, IGLU_CENTRAL_URL, PLUGIN_ID } from './constants'
import { normalizeUrl } from './registry-url'

it('uses the package name as the plugin id', () => expect(PLUGIN_ID).toBe(packageJson.name))

it('keeps 500 events per tracker by default', () => expect(DEFAULT_MAX_EVENTS).toBe(500))

it('writes Iglu Central already normalised, since registry URLs are compared as strings', () =>
	expect(normalizeUrl(IGLU_CENTRAL_URL)).toBe(IGLU_CENTRAL_URL))
