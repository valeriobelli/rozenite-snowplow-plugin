const DOCKER_REACHES_HOST_LOOPBACK = process.platform !== 'linux'

export const HOST_BIND_REACHABLE_FROM_DOCKER = DOCKER_REACHES_HOST_LOOPBACK ? '127.0.0.1' : '0.0.0.0'

export const SCHEMAS_PORT = 8099

export const MICRO_PORT = 9090

export const FAKE_COLLECTOR_PORT = 9091
