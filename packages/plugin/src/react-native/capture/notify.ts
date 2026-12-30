export const notifyAll = <T>(listeners: Set<(value: T) => void>, value: T) => {
	listeners.forEach((listener) => {
		try {
			listener(value)
		} catch {}
	})
}
