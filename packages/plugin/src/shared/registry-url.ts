const TRAILING_SLASHES = /\/+$/u

// Shared by the app and the panel, so a URL typed with a trailing slash or spaces matches the same key on both sides.
export const normalizeUrl = (url: string): string => url.trim().replace(TRAILING_SLASHES, '')
