import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useParams, useRouter } from '@tanstack/react-router'
import { type JSX, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PreferenciaAndar } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { useAcaoUnica } from '../lib/acaoUnica'
import { type Aviso, type CaixaDeAvisos, DESTINO_DO_AVISO } from '../lib/avisos'
import { faixaDoExplorar } from '../lib/faixa'
import { erroDoImovel, previaDoImovel } from '../lib/imovel'
import { enviarInteresse } from '../lib/interesse'
import {
	abrirIdentidade,
	abrirImovel,
	abrirInteresse,
	abrirPreAprovacao,
	abrirRecusa,
	irParaAba,
	sairDaAnalise,
	voltarAoExplorar,
	voltarAoImovel,
} from '../lib/navegacao'
import { type ResultadoDoCredito, resultadoDoCredito } from '../lib/resultado'
import { fraseDestaAbertura, primeiroNome, useDigitarUmaVez } from '../lib/saudacao'
import { rotaDaTela } from '../lib/telas'
import { Analisando } from '../telas/Analisando'
import { ConfirmarInteresse } from '../telas/ConfirmarInteresse'
import { Detalhe } from '../telas/Detalhe'
import { Explorar, type SinoDoExplorar } from '../telas/Explorar'
import { ResultadoPodeContinuar } from '../telas/ResultadoPodeContinuar'
import { ResultadoPrecisaAvaliar } from '../telas/ResultadoPrecisaAvaliar'
import { ApresentacaoDaDuda } from '../ui/ApresentacaoDaDuda'
import { ChatLigado } from '../ui/BarraDeBaixo'

/**
 * As rotas da análise e do explorar ligam as telas puras à API. O contexto vem do router com o tipo declarado, e as
 * rotas anotam o retorno: este arquivo é importado pela árvore, e a inferência daria um tipo circular (M13).
 *
 * Erro de leitura ou do crédito sobe para a tela de erro da rota (`ErroDaRota`), que escolhe a ação pelo código:
 * tentar de novo, entrar de novo ou ver outros imóveis. A sessão que acaba vai para a abertura pelo `QueryClient`.
 * O erro sobe por `throw` no render, e não pelo `throwOnError` do Query: com ele, a leitura que falhou não repete ao
 * remontar (sem um `QueryErrorResetBoundary`), e o "Tentar de novo" daria o mesmo erro sem ir à API.
 */
const useContexto = (): Contexto => useRouter().options.context as Contexto

/** A 05 fica pelo menos isto na tela: menos que isso pisca e parece erro. */
const TEMPO_MINIMO_NA_ANALISE = 2000
const esperar = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms))

export function RotaDaAnalise(): JSX.Element {
	const { api, queryClient } = useContexto()
	const router = useRouter()
	const navegar = useNavigate()
	const [resultado, setResultado] = useState<ResultadoDoCredito | null>(null)
	const credito = useMutation({
		mutationFn: async () => {
			const [r] = await Promise.all([api.avaliarCredito(), esperar(TEMPO_MINIMO_NA_ANALISE)])
			return r
		},
		onSuccess: r => {
			void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			const proximo = resultadoDoCredito(r.estado)
			if (proximo === 'seguir') void navegar({ to: '/', replace: true })
			else setResultado(proximo)
		},
	})
	// Um pedido por montagem: o ref sobrevive à segunda passada do `StrictMode`, e o `isIdle` não (M8). O "Tentar de
	// novo" da tela de erro remonta a rota, e aí o crédito vai de novo.
	const pediu = useRef(false)
	const { mutate } = credito
	useEffect(() => {
		if (pediu.current) return
		pediu.current = true
		mutate()
	}, [mutate])

	if (credito.error) throw credito.error
	const verApartamentos = () => void sairDaAnalise(router)
	if (resultado === 'pode-continuar') return <ResultadoPodeContinuar aoVer={verApartamentos} />
	if (resultado === 'precisa-avaliar') return <ResultadoPrecisaAvaliar aoVer={verApartamentos} />
	return <Analisando />
}

const SEM_AVISOS: readonly Aviso[] = []
const semAvisos = () => SEM_AVISOS
const semAssinatura = () => () => {}

/**
 * O sino do Explorar (task 112) sobre a caixa de avisos do aparelho. Abrir guarda a hora (a de cada aviso conta dali);
 * fechar marca todos como lidos, e sair do Explorar com o painel aberto também. Sem a caixa (os testes que montam o
 * router sem ela), o sino fica vazio.
 */
function useSinoDoExplorar(caixa: CaixaDeAvisos | undefined, aoVer: () => void): SinoDoExplorar {
	const avisos = useSyncExternalStore(
		caixa?.assinar ?? semAssinatura,
		caixa?.avisos ?? semAvisos,
		caixa?.avisos ?? semAvisos,
	)
	const [abertoEm, setAbertoEm] = useState<number | null>(null)
	const fechar = useCallback(() => {
		setAbertoEm(null)
		caixa?.marcarTodosComoLidos()
	}, [caixa])
	const aberto = useRef(false)
	useEffect(() => {
		aberto.current = abertoEm !== null
	}, [abertoEm])
	useEffect(
		() => () => {
			if (aberto.current) caixa?.marcarTodosComoLidos()
		},
		[caixa],
	)
	return {
		avisos,
		aberto: abertoEm !== null,
		agora: abertoEm ?? 0,
		aoAlternar: () => (abertoEm === null ? setAbertoEm(Date.now()) : fechar()),
		aoFechar: fechar,
		aoVerAviso: () => {
			fechar()
			aoVer()
		},
	}
}

export function RotaDoExplorar(): JSX.Element {
	const { api, avisos } = useContexto()
	const router = useRouter()
	// a busca fica na tela, sem ir à URL nesta frente
	const [busca, setBusca] = useState('')
	const vitrine = useQuery({ queryKey: CHAVES.vitrine, queryFn: () => api.vitrine() })
	const jornada = useQuery({ queryKey: CHAVES.jornada, queryFn: () => api.obterJornada() })
	// task 114: o nome é enfeite da saudação; a leitura que falha só a deixa sem nome, e a tela segue
	const dados = useQuery({ queryKey: CHAVES.meusDados, queryFn: () => api.obterMeusDados() })
	const chatLigado = useContext(ChatLigado)
	const [frase] = useState(() => fraseDestaAbertura())
	const digitar = useDigitarUmaVez()
	// o toque num aviso leva aonde leva o toque na notificação; é a aba Minha compra, então troca a entrada
	const sino = useSinoDoExplorar(avisos, () => void irParaAba(router, DESTINO_DO_AVISO))
	// só sem dado: com dado em cache, a releitura que falhou não derruba a tela (o "Tentar de novo" não a reergueria)
	if (vitrine.error && !vitrine.data) throw vitrine.error
	if (jornada.error && !jornada.data) throw jornada.error
	const faixa = jornada.data ? faixaDoExplorar(jornada.data) : null
	const acaoDaFaixa = (f: typeof faixa): (() => void) | undefined => {
		if (f === 'CONFIRME_A_IDENTIDADE') return () => void abrirIdentidade(router)
		if (f === 'RECUSADA') return () => void abrirRecusa(router)
		// a tela do contato é a que a jornada diz (`telaAtual`), com o explorar atrás como nas outras faixas
		if (f === 'COMPLETE_OS_DADOS' && jornada.data)
			return () => void abrirPreAprovacao(router, rotaDaTela(jornada.data.telaAtual))
		// o passo de agora é o que a jornada diz (`telaAtual`), nunca um deduzido aqui
		if (f === 'CONTINUE_A_PREAPROVACAO' && jornada.data)
			return () => void abrirPreAprovacao(router, rotaDaTela(jornada.data.telaAtual))
		return undefined
	}
	return (
		<>
			<Explorar
				itens={vitrine.data ? (vitrine.data.empreendimentos ?? []) : undefined}
				busca={busca}
				aoBuscar={setBusca}
				faixa={faixa}
				aoAgirNaFaixa={acaoDaFaixa(faixa)}
				aoAbrir={id => void abrirImovel(router, id)}
				aoIrPara={caminho => void irParaAba(router, caminho)}
				saudacao={{
					nome: primeiroNome(dados.data?.nome ?? null),
					frase,
					digitar,
					aguardando: dados.isPending,
				}}
				sino={sino}
			/>
			{chatLigado && <ApresentacaoDaDuda aoConversar={() => void irParaAba(router, '/duda')} />}
		</>
	)
}

/** O `$id` das rotas do imóvel, lido sem o tipo da árvore (que importa este arquivo). */
const useIdDoImovel = (): string => (useParams({ strict: false }) as { id?: string }).id ?? ''

/**
 * 16: o empreendimento pelo `GET /empreendimentos/:id` (o valor vem dele, I2) e a faixa de quartos e metragem pela
 * vitrine, que o explorar já leu. A vitrine é só enfeite aqui: se ela falha, a linha some e o detalhe segue.
 */
export function RotaDoImovel(): JSX.Element {
	const { api } = useContexto()
	const router = useRouter()
	const id = useIdDoImovel()
	const imovel = useQuery({ queryKey: CHAVES.imovel(id), queryFn: () => api.obterEmpreendimento(id) })
	const vitrine = useQuery({ queryKey: CHAVES.vitrine, queryFn: () => api.vitrine() })
	if (imovel.error && !imovel.data) throw erroDoImovel(imovel.error)
	const item = (vitrine.data?.empreendimentos ?? []).find(i => i.id === id)
	return (
		<Detalhe
			empreendimento={imovel.data?.empreendimento ?? (item ? previaDoImovel(item) : undefined)}
			faixa={item ? { quartos: item.quartos, metragem: item.metragem } : undefined}
			aoVoltar={() => void voltarAoExplorar(router)}
			aoTerInteresse={() => void abrirInteresse(router, id)}
		/>
	)
}

/**
 * 17: `POST /interesses` com o empreendimento e a preferência de andar (task 93). A trava síncrona do `useAcaoUnica`
 * segura o segundo toque no mesmo tick (I6), e o `useMutation` leva a sessão que acabou à abertura. Enquanto o pedido
 * está em voo, a escolha não muda e o diálogo não fecha (o que se vê é o que foi enviado).
 */
export function RotaDoInteresse(): JSX.Element {
	const { api, queryClient, push } = useContexto()
	const router = useRouter()
	const id = useIdDoImovel()
	const [preferencia, setPreferencia] = useState<PreferenciaAndar | null>(null)
	const [erro, setErro] = useState<string>()
	const [enviado, setEnviado] = useState<string>()
	const [saida, setSaida] = useState<{ erro: unknown } | null>(null)
	/** A pré-pergunta do aviso de visita: uma vez, e só quando o sistema ainda vai perguntar (`Push.deveOferecer`). */
	const [aviso, setAviso] = useState(false)
	const registrar = useMutation({
		mutationFn: (preferenciaAndar: PreferenciaAndar) =>
			api.registrarInteresse({ empreendimentoId: id, preferenciaAndar }),
	})
	const enviar = useAcaoUnica(async (escolhida: PreferenciaAndar) => {
		const r = await enviarInteresse(() =>
			registrar.mutateAsync(escolhida).catch(e => {
				throw erroDoImovel(e)
			}),
		)
		if (r.tipo === 'enviado') {
			setEnviado(r.mensagem)
			// a Minha compra lida antes do interesse ficaria velha até o próximo refetch (M1 da revisão do plano da 31)
			void queryClient.invalidateQueries({ queryKey: CHAVES.minhaCompra })
			if (push && (await push.deveOferecer())) setAviso(true)
		} else if (r.tipo === 'erro') setErro(r.mensagem)
		else setSaida({ erro: r.erro })
	})
	if (saida) throw saida.erro
	const desistir = () => {
		if (!enviar.ocupado) void voltarAoImovel(router, id)
	}
	return (
		<ConfirmarInteresse
			preferencia={preferencia}
			aoEscolher={p => {
				if (enviar.ocupado) return
				setPreferencia(p)
				setErro(undefined)
			}}
			aoEnviar={() => {
				if (!preferencia) return setErro('Escolha o andar que você prefere.')
				setErro(undefined)
				void enviar.executar(preferencia)
			}}
			aoDesistir={desistir}
			ocupado={enviar.ocupado}
			erro={erro}
			enviado={enviado}
			aoVoltarAosImoveis={() => void voltarAoExplorar(router)}
			aviso={
				aviso
					? {
							aoQuerer: () => {
								setAviso(false)
								void push?.aceitar()
							},
							aoRecusar: () => {
								setAviso(false)
								push?.recusar()
							},
						}
					: undefined
			}
		/>
	)
}
