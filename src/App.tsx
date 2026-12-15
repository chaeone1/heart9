import { I18nProvider } from './i18n'
import { Camera } from './screens/Camera'
import { Home } from './screens/Home'
import { Studio } from './screens/Studio'
import { StoreProvider, useStore } from './state/store'

function Screens() {
  const { state } = useStore()
  switch (state.screen) {
    case 'camera':
      return <Camera />
    case 'studio':
      return <Studio />
    default:
      return <Home />
  }
}

export default function App() {
  return (
    <I18nProvider>
      <StoreProvider>
        <div className="app-root w-full">
          <Screens />
        </div>
      </StoreProvider>
    </I18nProvider>
  )
}
