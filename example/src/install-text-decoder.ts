import { TextDecoder } from '@exodus/bytes/encoding-lite.js'

if (!Reflect.has(globalThis, 'TextDecoder')) {
	Reflect.set(globalThis, 'TextDecoder', TextDecoder)
}
