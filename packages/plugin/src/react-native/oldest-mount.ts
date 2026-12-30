import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

interface Mounts {
	listeners: Set<() => void>
	mounts: Set<symbol>
}

const mountsByOwner = new WeakMap<object, Mounts>()

const mountsOf = (owner: object): Mounts => {
	const existing = mountsByOwner.get(owner)

	if (existing !== undefined) {
		return existing
	}

	const created: Mounts = { listeners: new Set(), mounts: new Set() }

	mountsByOwner.set(owner, created)

	return created
}

const notify = ({ listeners }: Mounts) =>
	listeners.forEach((listener) => {
		listener()
	})

export const useIsOldestMount = (owner: object): boolean => {
	const [mount] = useState(() => Symbol('mount'))
	const registry = mountsOf(owner)

	const subscribe = useCallback(
		(listener: () => void) => {
			registry.listeners.add(listener)

			return () => {
				registry.listeners.delete(listener)
			}
		},
		[registry]
	)

	useEffect(() => {
		registry.mounts.add(mount)
		notify(registry)

		return () => {
			registry.mounts.delete(mount)
			notify(registry)
		}
	}, [mount, registry])

	return useSyncExternalStore(subscribe, () => registry.mounts.values().next().value === mount)
}
