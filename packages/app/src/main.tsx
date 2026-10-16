import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import '@fontsource/nunito-sans/800.css'
import './estilos.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('index.html sem #raiz')
createRoot(raiz).render(
	<StrictMode>
		<p className="p-6 text-ink">DW Imóveis JP</p>
	</StrictMode>,
)
