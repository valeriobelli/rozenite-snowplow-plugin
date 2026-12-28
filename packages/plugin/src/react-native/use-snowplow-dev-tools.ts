import { getSession } from './runtime'
import { useSessionDevTools } from './session-dev-tools'

export const useSnowplowDevTools = (): void => useSessionDevTools(getSession())
