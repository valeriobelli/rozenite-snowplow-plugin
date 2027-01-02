import { RozeniteChannelProvider as BridgeChannelProvider } from '@rozenite/plugin-bridge'
import { RozeniteChannelProvider as TestingChannelProvider } from '@rozenite/testing'
import { expect, it } from 'vitest'

it("gets a second plugin-bridge through @rozenite/testing's ESM build, so harnesses import the provider from plugin-bridge", () =>
	expect(TestingChannelProvider).not.toBe(BridgeChannelProvider))
