export const escapeToken = (token: string) => token.replaceAll('~', '~0').replaceAll('/', '~1')

export const unescapeToken = (token: string) => token.replaceAll('~1', '/').replaceAll('~0', '~')
