const TRAILING_SLASHES = /\/+$/u

export const normalizeUrl = (url: string): string => url.trim().replace(TRAILING_SLASHES, '')
