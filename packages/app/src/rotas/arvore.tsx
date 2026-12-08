import { useQuery } from '@tanstack/react-query'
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
import { ErroDoCofre } from '../api/cofre'
import { CHAVES, type Contexto } from '../contexto'
import { fluxo } from '../entrada/fluxo'
import { codigoDoLink } from '../lib/link'
import { movimentoReduzidoAgora } from '../lib/movimento'
import { agirNoErro } from '../lib/navegacao'
import { rotaDaTela } from '../lib/telas'
import { tiposParaORoteador } from '../lib/transicoes'
import { TelaDeErro } from '../telas/Erro'
import { Provisoria } from '../telas/Provisoria'
import { ChatLigado } from '../ui/BarraDeBaixo'
import { InstalarNoCelular } from '../ui/InstalarNoCelular'
import { RotaDaMinhaCompra, RotaDoPerfil, RotaDosMeusDocumentos } from './compra'
import { RotaDaDuda } from './duda'
import {
	RotaDaAbertura,
	RotaDoCodigo,
	RotaDoConsentimento,
	RotaDoCpf,
	RotaDoEmail,
	RotaDoFaleComADw,
} from './entrada'
import { RotaDaAnalise, RotaDoExplorar, RotaDoImovel, RotaDoInteresse } from './explorar'
import { RotaDaCaptura, RotaDaIdentidade, RotaDaIdentidadeNaoConfirmada } from './identidade'
import {
	RotaDaConta,
	RotaDaPreAprovacao,
	RotaDaRecusa,
	RotaDoContato,
	RotaDosDocumentos,
} from './preaprovacao'

function ErroDaRota({ error }: { error: unknown }) {
	const router = useRouter()
	return <TelaDeErro erro={error} aoAgir={acao => void agirNoErro(router, acao)} />
}

/**
 * O aviso de instalar é global (vem do link da landing, em qualquer rota): a raiz é o único ponto sem tocar rota. A aba da
 * Duda também se decide aqui, uma vez para todas as telas com a barra.
 */
function RaizDoApp() {
	const { api } = raiz.useRouteContext()
	// a leitura que falha só deixa a aba da Duda de fora
	const chat = useQuery({
		queryKey: CHAVES.chatLigado,
		queryFn: () => api.situacaoDoChat(),
		retry: false,
		staleTime: 5 * 60_000,
	})
	return (
		<ChatLigado value={chat.data?.ligado === true}>
			<Outlet />
			<InstalarNoCelular />
		</ChatLigado>
	)
}

const raiz = createRootRouteWithContext<Contexto>()({
	component: RaizDoApp,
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
	// com sessão, o aparelho se registra para o aviso de visita (uma vez por sessão; sem a flag, nada roda)
	void context.push?.iniciar()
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

/**
 * A abertura lê o aviso da sessão que caiu e guarda o código do corretor do link no fluxo da entrada, que o leva à
 * verificação (C1). Quem já tem sessão vai direto para onde a jornada está.
 */
const abertura = createRoute({
	getParentRoute: () => raiz,
	path: '/abertura',
	validateSearch: (s: Record<string, unknown>): { aviso?: 'sessao'; c?: string } => ({
		...(s.aviso === 'sessao' ? { aviso: 'sessao' as const } : {}),
		...comCodigoDoLink(s),
	}),
	beforeLoad: async ({ context, search }) => {
		fluxo.guardarCorretor(search.c)
		if (await temSessaoNaEntrada(context)) throw redirect({ to: '/', replace: true })
	},
	component: function Abertura() {
		return <RotaDaAbertura aviso={abertura.useSearch().aviso} />
	},
})

/**
 * A sessão vista pelas rotas da entrada: o cofre que não lê conta como "sem sessão", e o caminho do CPF fica sempre
 * aberto (revisão final de 24/11). As rotas com sessão deixam o erro subir à tela de erro, que oferece entrar de novo.
 */
async function temSessaoNaEntrada(context: Contexto): Promise<boolean> {
	try {
		return await context.sessao.temSessao()
	} catch (erro) {
		if (erro instanceof ErroDoCofre) return false
		throw erro
	}
}

/**
 * As rotas da entrada são de quem ainda não entrou: com sessão, vão para onde a jornada está, com `replace`, e o
 * Voltar do aparelho depois de entrar não cai de novo no CPF ou no código (review da #285).
 */
async function soSemSessao({ context }: { context: Contexto }) {
	if (await temSessaoNaEntrada(context)) throw redirect({ to: '/', replace: true })
}

const consentimento = createRoute({
	getParentRoute: () => raiz,
	path: '/consentimento',
	beforeLoad: soSemSessao,
	validateSearch: (s: Record<string, unknown>): { termos?: 'mudaram' } =>
		s.termos === 'mudaram' ? { termos: 'mudaram' } : {},
	component: function Consentimento() {
		return <RotaDoConsentimento termos={consentimento.useSearch().termos} />
	},
})

/** Sem o aceite, o CPF não vai: a identificação exige a versão dos termos. */
const cpf = createRoute({
	getParentRoute: () => raiz,
	path: '/cpf',
	validateSearch: (s: Record<string, unknown>): { aviso?: 'venceu'; modo?: 'entrar' } => ({
		...(s.aviso === 'venceu' ? { aviso: 'venceu' as const } : {}),
		...(s.modo === 'entrar' ? { modo: 'entrar' as const } : {}),
	}),
	beforeLoad: async ({ context }) => {
		await soSemSessao({ context })
		if (!fluxo.ler().aceite) throw redirect({ to: '/consentimento' })
	},
	component: function Cpf() {
		const search = cpf.useSearch()
		return <RotaDoCpf aviso={search.aviso} modo={search.modo} />
	},
})

/**
 * O desafio e o CPF vivem só em memória (R5): recarregar no e-mail ou no código recomeça pelo CPF, sem tela quebrada
 * (Review Focus 3). Sem o aceite, a guarda do CPF ainda leva à 03.
 */
const exigirDesafio =
	(comDestino: boolean) =>
	async ({ context }: { context: Contexto }) => {
		await soSemSessao({ context })
		const { desafioId, destino } = fluxo.ler()
		if (!desafioId || (comDestino && !destino)) throw redirect({ to: '/cpf' })
	}

const email = createRoute({
	getParentRoute: () => raiz,
	path: '/email',
	beforeLoad: exigirDesafio(false),
	component: RotaDoEmail,
})

const codigo = createRoute({
	getParentRoute: () => raiz,
	path: '/codigo',
	beforeLoad: exigirDesafio(true),
	component: RotaDoCodigo,
})

const protegida = <P extends string>(path: P, component: () => JSX.Element) =>
	createRoute({ getParentRoute: () => raiz, path, beforeLoad: exigirSessao, component })

export const rotas = {
	inicio,
	abertura,
	consentimento,
	cpf,
	email,
	codigo,
	faleComADw: createRoute({
		getParentRoute: () => raiz,
		path: '/fale-com-a-dw',
		beforeLoad: soSemSessao,
		component: RotaDoFaleComADw,
	}),
	analisando: protegida('/analisando', RotaDaAnalise),
	explorar: protegida('/explorar', RotaDoExplorar),
	imovel: protegida('/imoveis/$id', RotaDoImovel),
	interesse: protegida('/imoveis/$id/interesse', RotaDoInteresse),
	minhaCompra: protegida('/minha-compra', RotaDaMinhaCompra),
	meusDocumentos: protegida('/minha-compra/documentos', RotaDosMeusDocumentos),
	perfil: protegida('/perfil', RotaDoPerfil),
	duda: protegida('/duda', RotaDaDuda),
	identidade: protegida('/identidade', RotaDaIdentidade),
	capturaDaIdentidade: protegida('/identidade/captura', RotaDaCaptura),
	identidadeNaoConfirmada: createRoute({
		getParentRoute: () => raiz,
		path: '/identidade/nao-confirmada',
		beforeLoad: exigirSessao,
		validateSearch: (s: Record<string, unknown>): { motivo?: 'rosto' | 'documento' } =>
			s.motivo === 'rosto' || s.motivo === 'documento' ? { motivo: s.motivo } : {},
		component: RotaDaIdentidadeNaoConfirmada,
	}),
	preAprovacao: createRoute({
		getParentRoute: () => raiz,
		path: '/pre-aprovacao',
		beforeLoad: exigirSessao,
		// a seta dos documentos volta direto à 05B
		validateSearch: (s: Record<string, unknown>): { passo?: 'renda' } =>
			s.passo === 'renda' ? { passo: 'renda' } : {},
		component: RotaDaPreAprovacao,
	}),
	documentos: protegida('/pre-aprovacao/documentos', RotaDosDocumentos),
	recusa: protegida('/pre-aprovacao/recusada', RotaDaRecusa),
	conta: protegida('/conta', RotaDaConta),
	contato: protegida('/contato', RotaDoContato),
}

/** `history` e `isServer` só nos testes, que rodam sem `document` e com o histórico em memória. */
export function criarRouterDoApp(contexto: Contexto, teste?: { history: RouterHistory }) {
	return createRouter({
		routeTree: raiz.addChildren(Object.values(rotas)),
		context: contexto,
		defaultPreload: false,
		// task 111: cada navegação diz como a tela troca (aba, avançar, voltar), e o `estilos.css` anima o tipo
		defaultViewTransition: { types: tiposParaORoteador(movimentoReduzidoAgora) },
		...(teste ? { history: teste.history, isServer: false, origin: 'http://localhost' } : {}),
	})
}

declare module '@tanstack/react-router' {
	interface Register {
		router: ReturnType<typeof criarRouterDoApp>
	}
}
