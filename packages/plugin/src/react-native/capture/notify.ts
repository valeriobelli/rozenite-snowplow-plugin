import { guard } from '../errors/guard'

export const notifyAll = <T>(listeners: Set<(value: T) => void>, value: T) => {
	listeners.forEach((listener) => {
		guard(() => listener(value))
	})
}
