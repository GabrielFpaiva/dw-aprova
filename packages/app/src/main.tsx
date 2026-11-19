import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/500.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import '@fontsource/nunito-sans/800.css'
import './estilos.css'
import { IconContext } from '@phosphor-icons/react'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ErroDaApi } from './api/erros'
import { criarDependencias } from './contexto'
import { DESTINO_DO_AVISO } from './lib/avisos'
import { instalarRodaNaMargem } from './lib/rodaNaMargem'
import { fraseDestaAbertura } from './lib/saudacao'
import { criarAoErroDeSessao } from './lib/sessaoCaiu'
import { instalarTransicaoSegura } from './lib/transicoes'
import { criarRouterDoApp } from './rotas/arvore'
import { capturarInstalacao } from './ui/InstalarNoCelular'

const { sessao, api, push, avisos, conferidor } = criarDependencias()
// a frase da saudação é da hora em que o app abriu, não da hora em que o Explorar monta (task 114)
fraseDestaAbertura()
instalarTransicaoSegura(document)
// antes do React montar: o Chrome pode disparar o beforeinstallprompt já na abertura
capturarInstalacao(window)

const aoErro = (erro: unknown) => aoErroDeSessao(erro)
const queryClient = new QueryClient({
	queryCache: new QueryCache({ onError: aoErro }),
	mutationCache: new MutationCache({ onError: aoErro }),
	defaultOptions: {
		queries: {
			retry: (falhas, erro) => !(erro instanceof ErroDaApi) && falhas < 2,
			refetchOnWindowFocus: false,
		},
	},
})
const router = criarRouterDoApp({ queryClient, sessao, api, push, avisos, conferidor })
// o toque no aviso de visita abre a Minha compra: o app não tem tela de visita (spec da 31)
push.aoTocarNaNotificacao = () => void router.navigate({ to: DESTINO_DO_AVISO })
// o app que volta ao primeiro plano traz para o sino o que chegou à bandeja enquanto estava fechado (task 112)
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'visible') void push.lerBandeja()
})
const aoErroDeSessao = criarAoErroDeSessao({
	queryClient,
	push,
	irParaAbertura: () => void router.navigate({ to: '/abertura', search: { aviso: 'sessao' }, replace: true }),
})

// no computador a roda do mouse na margem, fora da coluna, rola a tela (D-16)
instalarRodaNaMargem(window, document)

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('index.html sem #raiz')
createRoot(raiz).render(
	<StrictMode>
		<IconContext.Provider value={{ weight: 'fill' }}>
			<QueryClientProvider client={queryClient}>
				<RouterProvider router={router} />
			</QueryClientProvider>
		</IconContext.Provider>
	</StrictMode>,
)
