import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import './tema.js' // aplica el modo claro/oscuro antes de pintar
import './i18n' // aplica el idioma guardado (es / en)
import { registrarServiceWorker } from './utils/avisos'
import App from './App.jsx'

// Service worker: necesario para las notificaciones de vencimiento y para instalar la app en el celular
registrarServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
