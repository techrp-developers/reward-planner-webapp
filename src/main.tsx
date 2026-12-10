import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import ErrorBoundary from './components/common/ErrorBoundary'
import { captureSsoHandoff } from './modules/auth/sso/ssoHandoff'

// Takes a single sign-on handoff code out of the address bar before anything renders.
captureSsoHandoff()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)