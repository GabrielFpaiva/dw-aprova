import {
	createRootRouteWithContext,
	createRoute,
	createRouter,
	Outlet,
	type RouterHistory,
	redirect,
	useRouter,
} from '@tanstack/react-router'
import type { JSX } from 'react'
import { CHAVES, type Contexto } from '../contexto'
import { codigoDoLink } from '../lib/link'
import { rotaDaTela } from '../lib/telas'
import type { AcaoDoErro } from '../telas/acaoDoErro'
import { TelaDeErro } from '../telas/Erro'
import { Provisoria } from '../telas/Provisoria'
import { RotaDaAnalise, RotaDoExplorar } from './explorar'

function ErroDaRota({ error }: { error: unknown }) {
	const router = useRouter()
	const agir = async (acao: AcaoDoErro) => {
		if (acao.tipo === 'tentar') return router.invalidate()
		if (acao.tipo === 'explorar') return router.navigate({ to: '/explorar' })
		await router.options.context.sessao.sair()
		router.options.context.queryClient.clear()
		return router.navigate({ to: '/abertura', replace: true })
	}
	return <TelaDeErro erro={error} aoAgir={agir} />
}

const raiz = createRootRouteWithContext<Contexto>()({
	component: Outlet,
	errorComponent: ErroDaRota,
	notFoundComponent: () => <Provisoria nome="Página não encontrada" />,
})

/** O `?c=` do link do corretor atravessa a guarda: a API o usa na verificação do código (C1). */
const comCodigoDoLink = (search: Record<string, unknown>) => {
	const c = codigoDoLink(search)
	return c ? { c } : {}
}

/** Rota que exige sessão: sem refresh guardado, volta para a abertura, levando o `?c=`. */
async function exigirSessao({ context, location }: { context: Contexto; location: { search: unknown } }) {
	if (!(await context.sessao.temSessao()))
		throw redirect({ to: '/abertura', search: comCodigoDoLink(location.search as Record<string, unknown>) })
}

/** A guarda: sem sessão, abertura; com sessão, a rota da tela que a API manda. */
const inicio = createRoute({
	getParentRoute: () => raiz,
	path: '/',
	beforeLoad: async ({ context, location }) => {
		await exigirSessao({ context, location })
		const jornada = await context.queryClient.fetchQuery({
			queryKey: CHAVES.jornada,
			queryFn: () => context.api.obterJornada(),
			staleTime: 0,
		})
		throw redirect({ href: rotaDaTela(jornada.telaAtual), replace: true })
	},
})

/** A abertura lê o aviso da sessão que caiu e o código do corretor do link. */
const abertura = createRoute({
	getParentRoute: () => raiz,
	path: '/abertura',
	validateSearch: (s: Record<string, unknown>): { aviso?: 'sessao'; c?: string } => ({
		...(s.aviso === 'sessao' ? { aviso: 'sessao' as const } : {}),
		...comCodigoDoLink(s),
	}),
	component: () => <Provisoria nome="01 · Abertura" />,
})

const publica = <P extends string>(path: P, nome: string) =>
	createRoute({ getParentRoute: () => raiz, path, component: () => <Provisoria nome={nome} /> })
const provisoria = (nome: string) => () => <Provisoria nome={nome} />
const protegida = <P extends string>(path: P, component: () => JSX.Element) =>
	createRoute({ getParentRoute: () => raiz, path, beforeLoad: exigirSessao, component })

export const rotas = {
	inicio,
	abertura,
	consentimento: publica('/consentimento', '03 · Consentimento'),
	cpf: publica('/cpf', '04 · CPF'),
	email: publica('/email', '04.1 · E-mail'),
	codigo: publica('/codigo', '04.2 · Código'),
	faleComADw: publica('/fale-com-a-dw', '04.3 · Fale com a DW'),
	analisando: protegida('/analisando', RotaDaAnalise),
	explorar: protegida('/explorar', RotaDoExplorar),
	imovel: protegida('/imoveis/$id', provisoria('16 · Detalhe')),
	interesse: protegida('/imoveis/$id/interesse', provisoria('17 · Confirmar interesse')),
}

/** `history` e `isServer` só nos testes, que rodam sem `document` e com o histórico em memória. */
export function criarRouterDoApp(contexto: Contexto, teste?: { history: RouterHistory }) {
	return createRouter({
		routeTree: raiz.addChildren(Object.values(rotas)),
		context: contexto,
		defaultPreload: false,
		...(teste ? { history: teste.history, isServer: false, origin: 'http://localhost' } : {}),
	})
}

declare module '@tanstack/react-router' {
	interface Register {
		router: ReturnType<typeof criarRouterDoApp>
	}
}
