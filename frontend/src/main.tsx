import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startupPermitted } from './preflight.ts'

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('root element #root not found')

// Before App: without a secure context the app refuses to start (preflight.ts).
if (startupPermitted(rootEl)) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
