import { useSessionDevTools } from '../session/dev-tools'
import { getSession } from '../session/runtime'

export const useSnowplowDevTools = (): void => useSessionDevTools(getSession())
