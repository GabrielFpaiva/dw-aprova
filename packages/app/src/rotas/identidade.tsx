import { useMutation, useQuery } from '@tanstack/react-query'
import { type HistoryState, useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { type JSX, useEffect, useRef, useState } from 'react'
import { ErroDaApi, mensagemDoErro } from '../api/erros'
import type { SituacaoDaIdentidade } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { esperarDecisao } from '../identidade/espera'
import { verificarPeloProvedor } from '../identidade/verificacao'
import { useAcaoUnica } from '../lib/acaoUnica'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { voltarAoExplorar } from '../lib/navegacao'
import { EsperaDaIdentidade } from '../telas/EsperaDaIdentidade'
import { Identidade } from '../telas/Identidade'
import { IdentidadeConfirmada } from '../telas/IdentidadeConfirmada'
import { IdentidadeNaoConfirmada, type MotivoDaRecusa } from '../telas/IdentidadeNaoConfirmada'
import { Tela } from '../ui/Tela'

/**
 * As rotas da identidade (task 29, frente 4): 04A, a espera (04E), a confirmada (04G, reação local) e a 04H. O
 * contexto vem do router com o tipo declarado, e as rotas anotam o retorno (M13, como em `explorar.tsx`).
 *
 * A sessão que cai vai à abertura com o aviso pelos caches do `QueryClient` (J5): o "Começar" é um `useMutation`, e a
 * espera e a 04H leem pelo cache de leituras. Aqui ela não vira erro na tela. As saídas trocam a tela (`replace`):
 * o Voltar do aparelho não volta a uma espera que já acabou.
 */
const useContexto = (): Contexto => useRouter().options.context as Contexto

const MOTIVO: Partial<Record<SituacaoDaIdentidade, MotivoDaRecusa>> = {
	ROSTO_NAO_CONFIRMADO: 'rosto',
	DOCUMENTO_NAO_CONFIRMADO: 'documento',
}

const sessaoCaiu = (e: unknown) => e instanceof ErroDaApi && e.codigo === 'SESSAO_INVALIDA'

/**
 * A seta das telas 04: os imóveis. Aberta pela faixa do explorar, desfaz até ele; aberta pela guarda, troca a tela
 * pelo explorar (`voltarAoExplorar`). A faixa "Confirme sua identidade" traz a pessoa de volta.
 */
const useVoltarAosImoveis = () => {
	const router = useRouter()
	return () => void voltarAoExplorar(router)
}

/** As trocas de tela dentro da identidade levam o `atras` da entrada: a seta segue desfazendo até o explorar. */
const mesmoAtras = (s: HistoryState) => s

/**
 * 04A: o aceite do rosto, a sessão na API e a verificação da Didit. Fechar o modal deixa na 04A, sem erro. A etapa
 * que já mudou (outro aparelho, ou a Didit desligada no meio) relê a jornada e segue a guarda (J10).
 */
export function RotaDaIdentidade(): JSX.Element {
	const { api, queryClient, verificar = verificarPeloProvedor } = useContexto()
	const navegar = useNavigate()
	const voltar = useVoltarAosImoveis()
	const [aceito, setAceito] = useState(false)
	const [erro, setErro] = useState<string>()
	const abrir = useMutation({ mutationFn: () => api.abrirSessaoDeIdentidade() })
	// a seta com a sessão sendo aberta: a resposta que chega depois não abre o modal por cima do explorar (revisão da #301)
	const montada = useRef(true)
	useEffect(() => {
		montada.current = true
		return () => {
			montada.current = false
		}
	}, [])
	const comecar = useAcaoUnica(async () => {
		setErro(undefined)
		try {
			const { url, provedor } = await abrir.mutateAsync()
			if (!montada.current) return
			const fim = await verificar(provedor, url)
			if (fim === 'concluida') await navegar({ to: '/identidade/espera', replace: true, state: mesmoAtras })
			else if (fim === 'falhou') setErro('A verificação não abriu. Tente de novo.')
		} catch (e) {
			if (sessaoCaiu(e)) return
			if (e instanceof ErroDaApi && e.codigo === 'PROVA_DE_VIDA_EM_EXCESSO')
				return void navegar({
					to: '/identidade/nao-confirmada',
					search: { motivo: 'esgotado' },
					replace: true,
					state: mesmoAtras,
				})
			if (
				e instanceof ErroDaApi &&
				(e.codigo === 'TRANSICAO_INVALIDA' || e.codigo === 'PROVA_DE_VIDA_NAO_CONFIGURADA')
			) {
				await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				return void navegar({ to: '/', replace: true })
			}
			// o app instalado com a versão de termos de antes (plano P17): só a atualização resolve
			if (e instanceof ErroDaApi && e.codigo === 'TERMOS_DESATUALIZADOS')
				return setErro('Os termos mudaram. Atualize o aplicativo para continuar.')
			setErro(mensagemDoErro(e))
		}
	})
	return (
		<Identidade
			aceito={aceito}
			aoAceitar={a => {
				setAceito(a)
				setErro(undefined)
			}}
			aoComecar={() => void comecar.executar()}
			aoVoltar={voltar}
			ocupado={comecar.ocupado}
			erro={erro}
		/>
	)
}

/**
 * 04E: pergunta à API até a decisão, uma pergunta por vez. Confirmada, a 04G é reação local (CLAUDE.md, estados de
 * passagem). A tela que sai (o Voltar, a sessão que caiu) desliga a espera: nada de pergunta nem de navegação depois
 * (J3). A leitura passa pelo cache, e o `SESSAO_INVALIDA` vai à abertura por ele.
 */
export function RotaDaEspera(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const voltar = useVoltarAosImoveis()
	const [estado, setEstado] = useState<'esperando' | 'confirmada' | 'demorou'>('esperando')
	const [falha, setFalha] = useState<{ erro: unknown } | null>(null)
	const espera = useRef<AbortController | null>(null)
	useEffect(() => {
		const tela = new AbortController()
		espera.current = tela
		const consultar = async () =>
			(
				await queryClient.fetchQuery({
					queryKey: [...CHAVES.identidade, 'espera'],
					queryFn: () => api.consultarSessaoDeIdentidade(),
					staleTime: 0,
					retry: false,
				})
			).situacao
		esperarDecisao(consultar, { sinal: tela.signal })
			.then(fim => {
				if (fim === 'PAROU') return
				void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				if (fim === 'CONFIRMADO') return setEstado('confirmada')
				if (fim === 'DEMOROU') return setEstado('demorou')
				const motivo = MOTIVO[fim]
				if (motivo)
					return void navegar({
						to: '/identidade/nao-confirmada',
						search: { motivo },
						replace: true,
						state: mesmoAtras,
					})
				void navegar({ to: '/identidade', replace: true, state: mesmoAtras }) // EXPIRADA: começa de novo
			})
			.catch(erro => {
				if (tela.signal.aborted || sessaoCaiu(erro)) return
				// sem sessão de identidade (a espera aberta à mão): a verificação começa de novo
				if (erro instanceof ErroDaApi && erro.codigo === 'SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')
					return void navegar({ to: '/identidade', replace: true, state: mesmoAtras })
				setFalha({ erro })
			})
		return () => tela.abort()
	}, [api, navegar, queryClient])
	// a espera para no toque, antes da navegação: a resposta que chega durante a troca de tela não leva a lugar nenhum
	const sair = () => {
		espera.current?.abort()
		voltar()
	}
	if (falha) throw falha.erro
	if (estado === 'confirmada')
		return <IdentidadeConfirmada aoContinuar={() => void navegar({ to: '/', replace: true })} />
	return <EsperaDaIdentidade demorou={estado === 'demorou'} aoVerImoveis={sair} aoVoltar={sair} />
}

/**
 * 04H, pelo motivo da URL. A jornada em `FACE_FALHOU` chega pela guarda sem motivo (depois de recarregar, ou ao
 * reabrir o app): o motivo é o da última sessão (`GET /identidade/sessao`, revisão do plano J9), e o do rosto só
 * quando a sessão não diz.
 */
export function RotaDaIdentidadeNaoConfirmada(): JSX.Element {
	const { api } = useContexto()
	const navegar = useNavigate()
	const voltar = useVoltarAosImoveis()
	const { motivo: daUrl } = useSearch({ strict: false }) as { motivo?: MotivoDaRecusa }
	const ultima = useQuery({
		queryKey: [...CHAVES.identidade, 'ultima'],
		queryFn: () => api.consultarSessaoDeIdentidade(),
		enabled: !daUrl,
	})
	// a leitura que falha (rede, 5xx) vai à tela de erro da rota, e não ao texto do rosto (revisão da #301); só a jornada
	// antiga, sem sessão de identidade, fica com o do rosto. Só sem dado: com a sessão em cache, a releitura que falhou
	// não derruba a tela (o "Tentar de novo" não a reergueria)
	if (
		!daUrl &&
		ultima.error &&
		!ultima.data &&
		!(ultima.error instanceof ErroDaApi && ultima.error.codigo === 'SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')
	)
		throw ultima.error
	const motivo =
		daUrl ?? (ultima.isPending ? undefined : ((ultima.data && MOTIVO[ultima.data.situacao]) ?? 'rosto'))
	// enquanto lê, só a barra: o texto errado não pisca
	if (!motivo) return <Tela voltar={voltar}>{null}</Tela>
	return (
		<IdentidadeNaoConfirmada
			motivo={motivo}
			urlDoWhatsapp={WHATSAPP_DA_DW}
			aoTentarDeNovo={() => void navegar({ to: '/identidade', replace: true, state: mesmoAtras })}
			aoVoltar={voltar}
		/>
	)
}
