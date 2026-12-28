import { expect, it } from 'vitest'

import packageJson from '../../package.json'

import { DEFAULT_MAX_EVENTS, IGLU_CENTRAL_URL, PLUGIN_ID } from './constants'

it('uses the package name as the plugin id', () => expect(PLUGIN_ID).toBe(packageJson.name))

it('keeps 500 events per tracker by default', () => expect(DEFAULT_MAX_EVENTS).toBe(500))

// Registry URLs are compared as strings, so the built-in one must already be in normalised form.
it('writes Iglu Central without a trailing slash', () => expect(IGLU_CENTRAL_URL).toBe('https://iglucentral.com'))
