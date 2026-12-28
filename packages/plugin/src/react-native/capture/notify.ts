// One throwing subscriber must not stop the others, nor the store call that emitted the change.
export const notifyAll = <T>(listeners: Set<(value: T) => void>, value: T) => {
	listeners.forEach((listener) => {
		try {
			listener(value)
		} catch {
			// Swallowed on purpose: see above.
		}
	})
}
