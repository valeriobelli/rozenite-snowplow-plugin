import { test as mobileTest } from '@e2e-dev/mobile'

import type config from '../e2e.config'

export const test = mobileTest.extend<object, object, typeof config>()
