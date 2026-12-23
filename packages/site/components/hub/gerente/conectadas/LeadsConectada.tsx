'use client'

import { UserRoundCheck } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { comecarAtividade } from '@/lib/hub/atividade'
import { mascararCpf, mascararTelefone } from '@/lib/hub/cadastroDeCliente'
import { rotuloDaOrigem } from '@/lib/hub/cadastroDeLead'
import {
	avisoDaDistribuicao,
	avisoDoEnvio,
	avisoDoEnvioASi,
	avisoDoLote,
	avisoDosEnviosParaVoce,
	type CorretorParaEnviar,
	corretoresDoEnvio,
	type EnvioNaLinha,
	envioComLinhaAtual,
	envioComLinhaVelha,
	linhaDoEnvioAberto,
	mensagemDoEnvio,
	podeEnviarAgora,
	rotuloDoEnvio,
	seloDoEnvio,
	semResultadoDaBusca,
	subtituloDoLote,
	temParaQuemEnviar,
	textoDoEnvio,
	type VoceNoEnvio,
} from '@/lib/hub/envioDoLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemDaAcao } from '@/lib/hub/falhas'
import { type MudancaDeFiltros, textoDaBusca } from '@/lib/hub/filtrosNaUrl'
import type { DestinosDoForcar } from '@/lib/hub/forcarEtapa'
import { duracaoDesde } from '@/lib/hub/formatar'
import {
	ABA_VENCENDO,
	ATRIBUICOES_DA_FILA,
	type AtribuicaoNaFila,
	abaDaUrl,
	aListaEAFila,
	atribuicoesDaFila,
	CREDITOS_DA_FILA,
	type CreditoNaFila,
	caminhoDosLeadsDoGerente,
	type EstadoNaFilaDoGerente,
	type FiltrosDosLeads,
	type IndicadoresDosLeads,
	lerFiltrosDosLeads,
	ORIGENS_DA_FILA,
	type OrdemNaFila,
	type OrigemNaFila,
	recortaPorPrazo,
	recorteNaTela,
	responsavelDeTodos,
	rotaDosLeads,
	subtituloDaFila,
	TRIAGENS_DA_FILA,
	type TriagemNaFila,
	textoDoCampoDeBusca,
	vazioDaFila,
} from '@/lib/hub/leadsDoGerente'
import { trocarDeModo } from '@/lib/hub/modo'
import { ORDEM_PADRAO_DOS_LEADS, ordemNaUrl } from '@/lib/hub/ordemDosLeads'
import { lerPagina, type PaginaDaLista } from '@/lib/hub/paginacao'
import {
	caminhoDaDelegacao,
	linhaVelha,
	mensagemDoErroDaTriagem,
	rotuloDaTriagem,
	tomDaTriagem,
	triagemEncerrada,
} from '@/lib/hub/triagem'
import { useAcao } from '@/lib/hub/useAcao'
import { useAgoraDoServidor } from '@/lib/hub/useAgora'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import {
	avisoDoVinculo,
	caminhoDoVinculo,
	corpoDoVinculo,
	erroDoCpfDoVinculo,
	linhaDoVinculoAberto,
	mensagemDoVinculo,
	podeVincularAgora,
	vinculoComLinhaVelha,
} from '@/lib/hub/vinculoDoLead'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { useNovoLead } from '../../corretor/conectadas/useNovoLead'
import type { EstadoDoLead } from '../../corretor/Leads'
import { DialogoDeEscolha } from '../../DialogoDeEscolha'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { useDialogoDeTriagem } from '../../useDialogoDeTriagem'
import type { EscolhaDoVinculo } from '../DialogoDeVinculo'
import { CabecalhoDaFila, type FiltrosDaFila, LeadsParaRecuperar } from '../Leads'
import { acaoNovoLead, NAVBAR_DO_GERENTE } from '../navbar'
import { useLeadNoLugar } from './useLeadNoLugar'

/** O que `GET /hub/gerente/leads` devolve (LeadsDoGerenteOutputSchema, na API). */
interface LeadsLidos {
	indicadores: IndicadoresDosLeads
	prazoDeContatoDias: number
	contagem: Record<'TODOS' | EstadoNaFilaDoGerente, number>
	pagina?: PaginaDaLista
	corretores: { id: string; nome: string }[]
	/** Para quem delegar a triagem (task 62). Ausente na API de antes da 0054. */
	correspondentes?: { id: string; nome: string }[]
	leads: {
		id: string
		/** Nulo no lead da página de captura (task 60), que chega antes do CPF. */
		clienteId: string | null
		cliente: string
		cpf: string | null
		/** O inteiro, só enquanto a triagem está aberta; a API de antes não manda. */
		cpfParaTriar?: string | null
		corretor: string | null
		/** O id do responsável (task 63); a API de antes não manda. */
		corretorId?: string | null
		motivoDoBloqueio: null
		esperandoDesdeEm: string | Date
		estado: EstadoNaFilaDoGerente
		vencendoOPrazo: boolean
		/** `OrigemDoLead`, do "Novo lead" do Hub. */
		origem: string | null
		/** Task 63; a API de antes não manda os dois: sem eles, a linha fica sem "Enviar". */
		envio?: EnvioNaLinha | null
		podeEnviar?: boolean
		/**
		 * Task 62. Ausentes na API de antes da 0054 (a Vercel sobe antes do Render): sem eles, a coluna
		 * não oferece ação nenhuma, que a API de antes responderia com 404.
		 */
		telefone?: string | null
		triagem?: string | null
		triagemDescricao?: string | null
		triagemDelegadaA?: { id: string; nome: string } | null
		/** Task 75; a API de antes não manda: sem ele, a linha fica sem "Vincular" (a rota não existe). */
		podeVincular?: boolean
		/** Task 75: o cliente com o mesmo WhatsApp do lead da captura, como sugestão. */
		mesmoWhatsApp?: { clienteId: string; nome: string } | null
		/**
		 * 21/12 (pedido da Jhulyenne): o que a gerente faz no lugar do corretor, pela régua da B02, e os destinos do
		 * "Avançar para…"/"Voltar para…". A API de antes não manda: sem eles, a linha fica sem essas ações.
		 */
		proximoContato?: EstadoDoLead | null
		podeEncerrar?: boolean
		podeLiberar?: boolean
		forcar?: DestinosDoForcar
		/** A etapa de agora veio do "Avançar para…" da gerente: "feito por fora" ao lado do selo. */
		porFora?: boolean
	}[]
	/** Os corretores e as outras gerentes ativos para o "Enviar lead" (task 63 e 118); a API de antes não manda. */
	paraEnviar?: CorretorParaEnviar[]
	/** A gerente que pede (task 118), para se escolher no "Enviar lead"; a API de antes não manda. */
	voce?: VoceNoEnvio | null
	/** O prazo de cada envio esperando o aceite dela (task 118), o que vence primeiro antes; a API de antes não manda. */
	enviosParaVoce?: (string | Date)[]
	/** O relógio da leitura (review da #189): o prazo do envio conta dele; a API de antes não manda. */
	agora?: string | Date
	/**
	 * Os recortes da task 72 que a API aplicou. A API de antes não manda e ignora os parâmetros: sem o
	 * campo, a tela não oferece os filtros, em vez de mostrar um filtro que não filtra.
	 */
	recorte?: {
		triagem: string | null
		atribuicao: string | null
		/** Task 76; a API da 72 não manda. */
		origem?: string | null
		credito?: string | null
		/** Task 95: a ordem aplicada; a API de antes da 95 não manda, e a tela não oferece a ordem. */
		ordem?: string | null
		/**
		 * 125-D (D-3): `'VENCENDO'` ou nulo. O sinal de que a API recorta por prazo é a **chave** (`recortaPorPrazo`): a
		 * API de antes manda o `recorte` com as chaves acima e sem esta, e a aba "Vencendo o prazo" não aparece.
		 */
		prazo?: 'VENCENDO' | null
	}
}

type LeadLido = LeadsLidos['leads'][number]

/**
 * O "Enviar lead" aberto: o lead, a busca e o corretor escolhido. A linha do lead guardada ao abrir segura
 * o diálogo quando o lead sai só da lista filtrada, e não da fila (review da #192).
 */
interface EnvioAberto {
	leadId: string
	linha: LeadLido
	busca: string
	escolhido: string | null
	erro?: string
}

/**
 * O "Vincular ao cliente" aberto (task 75): o lead, a escolha e o CPF digitado. A linha guardada segura o
 * diálogo quando o lead sai só da lista filtrada, e não da fila (review da #194, a regra do envio na #192).
 */
interface VinculoAberto {
	leadId: string
	linha: LeadLido
	escolha: EscolhaDoVinculo
	cpf: string
	erroDoCpf?: string
	erro?: string
}

/** A busca vai à URL (e à API) quando a digitação para, não a cada tecla. */
const ESPERA_DA_BUSCA_MS = 300

/**
 * O `focoDeRetorno` dos diálogos de Triar e Delegar (125-B3, C-14): o `Dialogo` devolve o foco ao ⋯ que abriu se ele
 * continua na linha, e, senão (a linha saiu da leitura), cai aqui, na região da lista (`tabIndex={-1}`, de `Leads`).
 */
const regiaoDaLista = () => document.querySelector<HTMLElement>('[data-slot="regiao-da-lista"]')

/**
 * A busca da A02 com espera: o campo responde a cada letra (`escrever`) e a URL, e com ela a API, só recebe o texto
 * (`aplicar`) depois de `ESPERA_DA_BUSCA_MS` sem digitar. Cada `buscar` cancela o timer do anterior: o "Limpar tudo"
 * da barra chama `buscar('')` (`BarraDeFiltros`), e digitar e limpar em menos de 300 ms não deixa o texto velho
 * chegar à URL (125-A, C-8).
 */
export function criarBuscaDaFila({
	escrever,
	aplicar,
	ms = ESPERA_DA_BUSCA_MS,
}: {
	escrever: (texto: string) => void
	aplicar: (texto: string) => void
	ms?: number
}) {
	let espera: ReturnType<typeof setTimeout> | undefined
	return {
		buscar(novo: string) {
			escrever(novo)
			clearTimeout(espera)
			espera = setTimeout(() => {
				espera = undefined
				aplicar(novo)
			}, ms)
		},
		/** Há texto digitado esperando a URL: o "voltar" do navegador não o apaga. */
		digitando: () => espera !== undefined,
		/**
		 * O "Limpar tudo": o campo zera na hora e a espera que o `buscar('')` da barra acabou de agendar morre, sem
		 * agendar outra. A URL a troca a `mudancasDeLimparTudo`, numa chamada só com as dimensões: um `trocar({ busca: '' })`
		 * 300 ms depois sobrescreveria o filtro que a pessoa escolheu nesse intervalo.
		 */
		limpar() {
			clearTimeout(espera)
			espera = undefined
			escrever('')
		},
		cancelar() {
			clearTimeout(espera)
			espera = undefined
		},
	}
}

/**
 * A `aoTrocar` da barra da A02: o "Limpar tudo" manda `busca` junto das dimensões, e então a espera da busca morre
 * (`limpar`) e a URL troca numa chamada só. O ✕ do chip e o painel mandam só a chave da dimensão.
 */
export function trocaDaBarraDaFila(
	fila: Pick<ReturnType<typeof criarBuscaDaFila>, 'limpar'>,
	trocar: (mudanca: Partial<FiltrosDosLeads>) => void,
) {
	return (mudancas: MudancaDeFiltros) => {
		if ('busca' in mudancas) fila.limpar()
		trocar(mudancaDaBarra(mudancas))
	}
}

/** As dimensões da barra da A02 com o que a tela mostra escolhido e as opções de cada uma. */
function filtrosDaBarra(
	aplicado: Pick<
		NonNullable<ReturnType<typeof recorteNaTela>>,
		'triagem' | 'atribuicao' | 'origem' | 'credito' | 'comOrigemECredito'
	>,
): FiltrosDaFila {
	return {
		triagem: { escolhido: aplicado.triagem, opcoes: TRIAGENS_DA_FILA },
		// o estado completo do envio só com a API da 76 (review da #197)
		atribuicao: { escolhido: aplicado.atribuicao, opcoes: atribuicoesDaFila(aplicado.comOrigemECredito) },
		// task 76: só com a API que os aplica (o `recorte` traz os dois campos)
		...(aplicado.comOrigemECredito
			? {
					origem: { escolhido: aplicado.origem, opcoes: ORIGENS_DA_FILA },
					credito: { escolhido: aplicado.credito, opcoes: CREDITOS_DA_FILA },
				}
			: {}),
	}
}

/**
 * As dimensões da barra com a leitura falhada. Sem `recorte` para dizer o que a leitura aplicou, o chip é o que a URL
 * escolheu, e a barra tem de poder desfazê-lo: a atribuição do estado do envio (task 76) que a URL traz entra nas
 * opções mesmo sem a origem nem o crédito na URL, que é o que diz "API da 76" numa leitura pronta. Sem isso, o
 * `?atribuicao=EXPIRADO` não virava chip, e a pessoa ficava presa a um filtro que a tela não mostra.
 */
export function filtrosDaLeituraFalhada(
	filtros: Pick<FiltrosDosLeads, 'triagem' | 'atribuicao' | 'origem' | 'credito'>,
): FiltrosDaFila {
	const comOrigemECredito = !!(filtros.origem || filtros.credito)
	const daFila = atribuicoesDaFila(comOrigemECredito)
	const da76DaUrl = ATRIBUICOES_DA_FILA.filter(o => o.id === filtros.atribuicao)
	const barra = filtrosDaBarra({
		triagem: filtros.triagem ?? null,
		atribuicao: filtros.atribuicao ?? null,
		origem: filtros.origem ?? null,
		credito: filtros.credito ?? null,
		comOrigemECredito,
	})
	return {
		...barra,
		atribuicao: {
			escolhido: barra.atribuicao.escolhido,
			opcoes: ATRIBUICOES_DA_FILA.filter(o => daFila.includes(o) || da76DaUrl.includes(o)),
		},
	}
}

/**
 * As trocas da barra (`aoTrocar`) no vocabulário da A02: só as chaves das dimensões e a busca passam. O `corretor` não
 * passa nunca, e a aba tem o handler dela: o `?corretor=` de um link antigo não chega à chamada (D-16).
 */
export function mudancaDaBarra(mudancas: MudancaDeFiltros): Partial<FiltrosDosLeads> {
	const mudanca: Partial<FiltrosDosLeads> = {}
	if ('triagem' in mudancas) mudanca.triagem = (mudancas.triagem || null) as TriagemNaFila | null
	if ('atribuicao' in mudancas) mudanca.atribuicao = (mudancas.atribuicao || null) as AtribuicaoNaFila | null
	if ('origem' in mudancas) mudanca.origem = (mudancas.origem || null) as OrigemNaFila | null
	if ('credito' in mudancas) mudanca.credito = (mudancas.credito || null) as CreditoNaFila | null
	if ('busca' in mudancas) mudanca.busca = mudancas.busca ?? ''
	return mudanca
}

/**
 * A02 do Gerente ligada à API (task 53). Aba, busca, triagem, atribuição (task 72), origem e crédito (task 76) moram
 * na URL; a troca mantém a tela e a barra do topo avisa (`manterAoTrocar`), como nas outras listas. O corretor não
 * é lido da URL (D-16).
 */
export function LeadsDoGerenteConectada({ iniciais }: { iniciais: string }) {
	const router = useRouter()
	const { consulta, trocar: trocarNaUrl } = useFiltrosNaUrl()
	const filtros = lerFiltrosDosLeads(consulta)
	const [texto, setTexto] = useState(filtros.busca)

	/**
	 * Parte do que já foi pedido, e não só da URL: a aba trocada na espera da busca sumia quando a busca chegava
	 * (review da task 53), e num aparelho lento a segunda troca apagava a primeira (#408). O `corretor` de um link
	 * antigo sai da URL na primeira troca.
	 */
	const trocar = (mudanca: Partial<FiltrosDosLeads>) => trocarNaUrl({ corretor: null, ...mudanca })
	const trocarAgora = useRef(trocar)
	trocarAgora.current = trocar

	const [fila] = useState(() =>
		criarBuscaDaFila({
			escrever: setTexto,
			aplicar: busca => trocarAgora.current({ busca: textoDaBusca(busca) }),
		}),
	)
	useEffect(() => fila.cancelar, [fila])

	// O "voltar" do navegador troca a busca da URL: o campo acompanha, se ninguém está digitando.
	useEffect(() => {
		if (!fila.digitando()) setTexto(atual => textoDoCampoDeBusca(atual, filtros.busca))
	}, [filtros.busca, fila])

	const pagina = lerPagina(consulta)
	const caminho = caminhoDosLeadsDoGerente(filtros)
	const caminhoComPagina = `${caminho}${caminho.includes('?') ? '&' : '?'}pagina=${pagina}`
	const leitura = useLeitura<LeadsLidos>(caminhoComPagina, { manterAoTrocar: true })
	// se a barra já apareceu nesta montagem (a falha ou a fila): o `carregando` de depois usa a mesma raiz e não a remonta
	const barraJaApareceu = useRef(false)
	useEffect(() => {
		if (leitura.estado !== 'carregando') barraJaApareceu.current = true
	}, [leitura.estado])
	/**
	 * A API desta tela ordena (a última leitura pronta trouxe o campo `ordem` no `recorte`). A falha da leitura não traz
	 * `recorte`, e o botão da ordem tem de seguir montado nela, com o foco: a ordem trocada é a que pode ter causado a falha.
	 */
	const apiOrdena = useRef(false)
	const lidaComOrdem = leitura.estado === 'pronta' ? leitura.dados.recorte?.ordem !== undefined : null
	useEffect(() => {
		if (lidaComOrdem !== null) apiOrdena.current = lidaComOrdem
	}, [lidaComOrdem])
	/** O botão "Mais recentes / Mais antigos": o mesmo valor e o mesmo `aoTrocar` na fila e na tela da falha. */
	const botaoDaOrdem = {
		ordem: filtros.ordem ?? ORDEM_PADRAO_DOS_LEADS,
		aoTrocar: (nova: OrdemNaFila) => trocar({ ordem: ordemNaUrl(nova) }),
	}
	const irParaPagina = (n: number) => {
		const rota = rotaDosLeads(filtros)
		router.push(`${rota}${rota.includes('?') ? '&' : '?'}pagina=${n}`, { scroll: false })
	}
	/**
	 * O "Novo lead" também aqui, e não só na visão geral (06/11): no celular a gerente vinha à tela de Leads,
	 * não achava o botão e cadastrava pelo "Novo cliente", que pede tudo. O lead cadastrado relê a fila.
	 */
	const novoLead = useNovoLead(leitura.recarregar, true)
	const navbar = {
		...NAVBAR_DO_GERENTE,
		ativa: 'leads' as const,
		iniciais,
		acao: acaoNovoLead(novoLead.abrir),
	}
	/**
	 * O prazo do envio (5 min) anda na tela: o "Enviar" volta quando ele passa, sem esperar a releitura.
	 * Contado do `agora` do servidor, e não do relógio do aparelho (review da #189).
	 */
	const agora = useAgoraDoServidor(leitura.estado === 'pronta' ? leitura.dados.agora : undefined, 5_000)
	const [envio, setEnvio] = useState<EnvioAberto | null>(null)
	const [enviando, setEnviando] = useState(false)
	const emAndamento = useRef(false)
	const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null)
	const [erroNaTela, setErroNaTela] = useState<string | undefined>()
	const limparAviso = useCallback(() => setAviso(null), [])

	/**
	 * O diálogo só vale com o lead ainda na fila e sem envio aguardando: relida a lista (por outro Gerente,
	 * pelo intervalo), um lead que saiu dela ou ganhou envio fecha o diálogo com o aviso, em vez de oferecer
	 * um "Enviar" que dá 409 — e em vez de o diálogo voltar sozinho quando o lead voltar a poder. A lista
	 * filtrada não é a fila (review da #192): o lead que só saiu dela fica no diálogo (`linhaDoEnvioAberto`).
	 */
	const doEnvio =
		envio && leitura.estado === 'pronta'
			? linhaDoEnvioAberto(
					envio,
					leitura.dados.leads,
					aListaEAFila(filtros, leitura.dados.recorte, {
						linhas: leitura.dados.leads.length,
						naFila: leitura.dados.contagem.TODOS,
					}),
					agora,
				)
			: null
	/**
	 * A linha guardada é a última vista (segundo review da #192): cada releitura com o lead ainda listado a
	 * troca pela relida. Sem isto, o lead que ganhou corretor e depois saiu da lista filtrada deixava o
	 * diálogo dizendo "sem corretor".
	 */
	const lidos = leitura.estado === 'pronta' ? leitura.dados.leads : undefined
	useEffect(() => {
		if (lidos) setEnvio(atual => (atual ? envioComLinhaAtual(atual, lidos) : atual))
	}, [lidos])
	const envioVale = !!doEnvio
	const fechaSozinho = !!envio && leitura.estado === 'pronta' && !envioVale && !enviando
	useEffect(() => {
		if (!fechaSozinho) return
		setEnvio(null)
		setErroNaTela('Este lead mudou: saiu da fila ou já foi enviado a um corretor.')
	}, [fechaSozinho])

	// Task 75: vincular o lead da captura ao cliente do CPF.
	const [vinculo, setVinculo] = useState<VinculoAberto | null>(null)
	const [vinculando, setVinculando] = useState(false)
	const vinculoEmAndamento = useRef(false)
	/**
	 * Como o envio: o diálogo só vale com a linha ainda vinculável. Relida a lista, o lead que saiu da fila,
	 * ganhou cliente ou envio fecha o diálogo com o aviso, em vez de oferecer um "Vincular" que dá 409. O que
	 * só saiu da lista filtrada fica, com a última linha vista (review da #194, `linhaDoVinculoAberto`).
	 */
	const doVinculo =
		vinculo && leitura.estado === 'pronta'
			? linhaDoVinculoAberto(
					vinculo,
					leitura.dados.leads,
					aListaEAFila(filtros, leitura.dados.recorte, {
						linhas: leitura.dados.leads.length,
						naFila: leitura.dados.contagem.TODOS,
					}),
					agora,
				)
			: null
	// a linha guardada é a última vista, como a do envio
	useEffect(() => {
		if (lidos) setVinculo(atual => (atual ? envioComLinhaAtual(atual, lidos) : atual))
	}, [lidos])
	const vinculoVale = !!doVinculo
	const vinculoFechaSozinho = !!vinculo && leitura.estado === 'pronta' && !vinculoVale && !vinculando
	useEffect(() => {
		if (!vinculoFechaSozinho) return
		setVinculo(null)
		setErroNaTela('Este lead mudou: saiu da fila, ganhou cliente ou foi enviado a um corretor.')
	}, [vinculoFechaSozinho])

	// Task 62: triar, delegar e retomar.
	const triar = useDialogoDeTriagem(leitura.recarregar, regiaoDaLista)
	// 21/12: o contato, o "Liberar", o "Sem possibilidade" e o forçar de etapa, no lugar do corretor
	const noLugar = useLeadNoLugar({
		recarregar: leitura.recarregarComResultado,
		avisar: texto => setAviso({ texto, chave: Date.now() }),
		focoDeRetorno: regiaoDaLista,
	})
	/** Um lead pela coluna TRIAGEM, ou vários pela seleção em lote: o mesmo diálogo, um PUT por lead. */
	const [delegando, setDelegando] = useState<{ ids: string[]; nome: string } | null>(null)
	const [correspondente, setCorrespondente] = useState('')
	const [erroDaDelegacao, setErroDaDelegacao] = useState<string | undefined>()
	const delegar = useAcao(mensagemDoErroDaTriagem)
	const retomar = useAcao(mensagemDoErroDaTriagem)
	// o `erroNaTela` é o mesmo do envio (task 63): um aviso por vez sobre a lista

	const fecharDelegacao = () => {
		setDelegando(null)
		setCorrespondente('')
		setErroDaDelegacao(undefined)
	}

	const confirmarDelegacao = async () => {
		if (!delegando || !correspondente) return
		setErroDaDelegacao(undefined)
		const emLote = delegando.ids.length > 1
		let recusa: unknown
		let sobraram: string[] = []
		let mudaram = 0
		const ok = await delegar.executar('delegar', async () => {
			for (const [i, id] of delegando.ids.entries()) {
				try {
					await chamarApi(caminhoDaDelegacao(id), {
						metodo: 'PUT',
						corpo: { correspondenteId: correspondente },
					})
				} catch (e) {
					// no lote, o lead que saiu da fila não segura os outros
					if (emLote && linhaVelha(e)) {
						mudaram++
						continue
					}
					recusa = e
					sobraram = delegando.ids.slice(i)
					break
				}
			}
			await leitura.recarregar()
		})
		if (ok && recusa === undefined) {
			fecharDelegacao()
			if (mudaram > 0)
				setErroNaTela(`${mudaram} de ${delegando.ids.length} leads mudaram na fila e não foram delegados.`)
		} else if (recusa === undefined) {
			return
		} else if (linhaVelha(recusa)) {
			// a linha velha (o lead saiu da fila, review da #187): fecha e diz sobre a lista relida
			fecharDelegacao()
			setErroNaTela(mensagemDoErroDaTriagem(recusa))
		} else {
			// o correspondente desativado some da lista relida; o que já foi delegado sai do diálogo
			setDelegando({ ids: sobraram, nome: sobraram.length > 1 ? `${sobraram.length} leads` : delegando.nome })
			setCorrespondente('')
			setErroDaDelegacao(mensagemDaAcao(recusa, mensagemDoErroDaTriagem))
		}
	}

	/** Os leads marcados na A02, enviados ao mesmo corretor: um POST por lead, como o "Enviar" da linha. */
	const [lote, setLote] = useState<{
		ids: string[]
		busca: string
		escolhido: string | null
		erro?: string
	} | null>(null)

	const retomarTriagem = async (id: string) => {
		setErroNaTela(undefined)
		triar.limparErroNaTela()
		let recusa: unknown
		await retomar.executar(id, async () => {
			try {
				await chamarApi(caminhoDaDelegacao(id), { metodo: 'DELETE' })
			} catch (e) {
				recusa = e
				throw e
			}
			await leitura.recarregar()
		})
		// a linha velha (o correspondente já triou): relê para a coluna mostrar o que houve
		if (recusa !== undefined && linhaVelha(recusa)) await leitura.recarregar()
	}

	if (leitura.estado === 'erro' || (leitura.estado === 'carregando' && barraJaApareceu.current))
		// a leitura falhou, ou corre depois de a barra já ter aparecido (o ✕ do chip na tela de erro, o erro em cache
		// relido): a mesma tela da fila (`LeadsParaRecuperar` com `erro`) sob a mesma raiz, com a barra e os chips à vista
		// para desfazer o filtro, e o botão da ordem, se a API ordena (125-A, matriz de estados). Só o miolo troca (a falha ou o carregando, `erro` nulo); a
		// barra não remonta, e o painel aberto e o foco ficam. Os filhos seguem as posições da fila: o 2º (os diálogos da
		// triagem) e o 3º (o novo lead).
		return (
			<EsmaeceAoRecarregar recarregando={false}>
				<LeadsParaRecuperar
					navbar={navbar}
					erro={leitura.estado === 'erro' ? leitura.erro : null}
					abaAtiva={filtros.estado ?? 'TODOS'}
					// sem leitura não há `recorte` para dizer se a API recorta por prazo: a aba que a URL escolheu fica à vista
					// (sem contagem), para a pessoa ver o que está ligado e trocar
					comAbaVencendo={filtros.estado === ABA_VENCENDO}
					aoTrocarAba={aba => trocar({ estado: aba === 'TODOS' ? null : aba })}
					busca={texto}
					aoBuscar={fila.buscar}
					aoTrocarFiltros={trocaDaBarraDaFila(fila, trocar)}
					filtros={filtrosDaLeituraFalhada(filtros)}
					ordem={apiOrdena.current ? botaoDaOrdem : undefined}
				/>
				{null}
				{novoLead.dialogo}
			</EsmaeceAoRecarregar>
		)
	if (leitura.estado !== 'pronta')
		return (
			<>
				<EstadoDaTela forma={ESQUELETO_DA_TELA.A02} navbar={navbar} cabecalho={<CabecalhoDaFila />} />
				{novoLead.dialogo}
			</>
		)

	const { indicadores, contagem, corretores, leads, prazoDeContatoDias, correspondentes } = leitura.dados
	const paraEnviar = leitura.dados.paraEnviar ?? []
	/** A API de antes da task 118 não manda: ausente é `null`, e o diálogo fica como antes. */
	const voce = leitura.dados.voce ?? null
	const podeEscolher = temParaQuemEnviar(paraEnviar, voce)
	const paraVoce = avisoDosEnviosParaVoce(leitura.dados.enviosParaVoce, agora)
	/** A API de antes da 0054 não traz a triagem: sem ela, a coluna não oferece as ações. */
	const temTriagem = correspondentes !== undefined
	/**
	 * A API de antes da task 72 não filtra pela triagem nem pela atribuição (ver `recorte`): sem ele, `null`.
	 * O filtro da URL só aparece escolhido se a leitura diz que o aplicou (review da #192) — e, enquanto a leitura do
	 * pedido novo corre com a lista do anterior à vista, é o pedido em voo que vale, o da URL: o painel, o chip e o
	 * "(n)" mostram o que a pessoa acabou de escolher, e o eco só decide quando a resposta chega.
	 */
	const aplicado = recorteNaTela(filtros, leitura.dados.recorte, leitura.doCaminhoAnterior)
	/** O que a lista à vista foi lida com: a frase da lista vazia descreve ela, não o pedido em voo. */
	const daLista = recorteNaTela(filtros, leitura.dados.recorte)
	const porId = (id: string) => leads.find(l => l.id === id)
	/**
	 * A lista velha à vista enquanto a do recorte novo lê (`manterAoTrocar`): as ações dela esperam. A
	 * releitura de depois de uma ação não conta: ela acontece com a ação em andamento, que já trava as outras.
	 */
	const trocando = leitura.recarregando && !retomar.ocupada && !delegar.ocupada
	/**
	 * A aba "Vencendo o prazo" (125-D, D-3): só com a API que recorta por prazo (a **chave** `prazo` no `recorte`). A
	 * URL com `estado=VENCENDO` e a API de antes cai em "Todos": a leitura veio sem recorte e a lista é a fila inteira.
	 */
	const comAbaVencendo = recortaPorPrazo(leitura.dados.recorte)
	const estadoDaAba = abaDaUrl(filtros.estado, leitura.dados.recorte)
	const escolhido = corretores.find(c => c.id === filtros.corretor)
	const abrirEnvio = (leadId: string) => {
		const linha = porId(leadId)
		if (!linha) return
		// o aviso vermelho é um só para a lista: o de uma triagem ou "Retomar" anterior esconderia o do envio
		triar.limparErroNaTela()
		retomar.limparErro()
		setErroNaTela(undefined)
		setEnvio({ leadId, linha, busca: '', escolhido: null })
	}
	const fecharEnvio = () => setEnvio(null)

	const abrirVinculo = (leadId: string) => {
		triar.limparErroNaTela()
		retomar.limparErro()
		setErroNaTela(undefined)
		const lead = porId(leadId)
		if (!lead) return
		setVinculo({ leadId, linha: lead, escolha: lead.mesmoWhatsApp ? 'sugestao' : 'cpf', cpf: '' })
	}

	/**
	 * Vinculou: relê a A02 e só então fecha, com o aviso. Recusa de linha velha relê, fecha e deixa o erro sobre
	 * a lista; o resto (o cliente de outro corretor, o CPF recusado) relê e fica no diálogo.
	 */
	const confirmarVinculo = async () => {
		if (!vinculo || !doVinculo || vinculoEmAndamento.current) return
		const pelaSugestao = vinculo.escolha === 'sugestao' && doVinculo.mesmoWhatsApp
		if (!pelaSugestao) {
			const erroDoCpf = erroDoCpfDoVinculo(vinculo.cpf)
			if (erroDoCpf) {
				setVinculo(atual => (atual ? { ...atual, erroDoCpf } : atual))
				return
			}
		}
		const corpo = corpoDoVinculo(
			pelaSugestao && doVinculo.mesmoWhatsApp
				? { clienteId: doVinculo.mesmoWhatsApp.clienteId }
				: { cpf: vinculo.cpf },
		)
		vinculoEmAndamento.current = true
		setVinculando(true)
		const terminar = comecarAtividade()
		try {
			const resultado = await chamarApi<{ clienteNovo: boolean; fundido: boolean }>(
				caminhoDoVinculo(vinculo.leadId),
				{ metodo: 'POST', corpo },
			)
			await leitura.recarregar()
			setVinculo(null)
			setAviso({ texto: avisoDoVinculo(resultado), chave: Date.now() })
		} catch (falha) {
			const texto = mensagemDoVinculo(falha)
			await leitura.recarregar()
			if (vinculoComLinhaVelha(falha)) {
				setVinculo(null)
				setErroNaTela(texto)
			} else {
				setVinculo(atual => (atual ? { ...atual, erro: texto } : atual))
			}
		} finally {
			terminar()
			vinculoEmAndamento.current = false
			setVinculando(false)
		}
	}

	/**
	 * Enviou: relê a A02 e só então fecha, com o aviso (fechado antes, a linha velha ficava com "Enviar" por
	 * uma ida à API). Recusa de linha velha (o responsável que mudou e o já responsável entre elas) relê, fecha
	 * e deixa o erro sobre a lista; o resto (corretor inativo) relê e fica no diálogo, para escolher outro.
	 */
	const confirmarEnvio = async () => {
		if (!envio?.escolhido || !doEnvio || emAndamento.current) return
		const aSi = voce !== null && envio.escolhido === voce.id
		const corretor = paraEnviar.find(c => c.id === envio.escolhido)
		emAndamento.current = true
		setEnviando(true)
		const terminar = comecarAtividade()
		try {
			await chamarApi(`/leads/${envio.leadId}/envios`, {
				metodo: 'POST',
				/**
				 * O responsável que o diálogo mostra (`null`: "sem corretor"): a API recusa o envio se ele mudou
				 * (segundo review da #192). A linha da API de antes da task 63 não o traz: aí não vai.
				 */
				corpo: {
					corretorId: envio.escolhido,
					...(doEnvio.corretorId !== undefined && { responsavelEsperadoId: doEnvio.corretorId }),
				},
			})
			await leitura.recarregar()
			setEnvio(null)
			setAviso({
				texto: aSi ? avisoDoEnvioASi(1) : avisoDoEnvio(corretor?.nome ?? 'o corretor'),
				chave: Date.now(),
			})
		} catch (falha) {
			const texto = mensagemDoEnvio(falha, aSi)
			await leitura.recarregar()
			if (envioComLinhaVelha(falha)) {
				setEnvio(null)
				setErroNaTela(texto)
			} else {
				setEnvio(atual => (atual ? { ...atual, erro: texto } : atual))
			}
		} finally {
			terminar()
			emAndamento.current = false
			setEnviando(false)
		}
	}

	const confirmarLote = async () => {
		if (!lote?.escolhido || emAndamento.current) return
		const corretorId = lote.escolhido
		const aSi = voce !== null && corretorId === voce.id
		const corretor = paraEnviar.find(c => c.id === corretorId)
		emAndamento.current = true
		setEnviando(true)
		const terminar = comecarAtividade()
		let enviados = 0
		let jaEram = 0
		let mudaram = 0
		let recusa: unknown
		let sobraram: string[] = []
		try {
			for (const [i, id] of lote.ids.entries()) {
				const linha = porId(id)
				// fora da lista relida: mudou na fila
				if (!linha) {
					mudaram++
					continue
				}
				// já com este corretor (a seleção misturava responsáveis): nada a enviar, e não é erro
				if (linha.corretorId === corretorId) {
					jaEram++
					continue
				}
				try {
					await chamarApi(`/leads/${id}/envios`, {
						metodo: 'POST',
						corpo: {
							corretorId,
							...(linha.corretorId !== undefined && { responsavelEsperadoId: linha.corretorId }),
						},
					})
					enviados++
				} catch (falha) {
					if (envioComLinhaVelha(falha)) {
						mudaram++
						continue
					}
					recusa = falha
					sobraram = lote.ids.slice(i)
					break
				}
			}
			await leitura.recarregar()
			if (recusa !== undefined) {
				// o corretor inativo: o que já foi enviado sai do lote, e a escolha volta ao vazio
				setLote({ ids: sobraram, busca: '', escolhido: null, erro: mensagemDoEnvio(recusa, aSi) })
				return
			}
			setLote(null)
			const nome = corretor?.nome ?? 'o corretor'
			if (enviados > 0 || jaEram > 0)
				setAviso({ texto: avisoDoLote(enviados, jaEram, nome, aSi), chave: Date.now() })
			if (mudaram > 0)
				setErroNaTela(`${mudaram} de ${lote.ids.length} leads mudaram na fila e não foram enviados.`)
		} finally {
			terminar()
			emAndamento.current = false
			setEnviando(false)
		}
	}

	// "Você" é opção quando não é a responsável (de todos os marcados, no lote): só então os textos largam "corretor"
	const responsavelDoLote = lote ? responsavelDeTodos(lote.ids.flatMap(id => porId(id) ?? [])) : null
	const voceNoLote = voce !== null && voce.id !== responsavelDoLote
	const voceNoEnvio = voce !== null && voce.id !== (doEnvio?.corretorId ?? null)

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<LeadsParaRecuperar
				iniciais={iniciais}
				aoNovoLead={novoLead.abrir}
				enviosParaVoce={paraVoce && { ...paraVoce, aoAtender: () => trocarDeModo(true, '/dwhub/leads') }}
				indicadores={indicadores}
				contagem={contagem}
				abaAtiva={estadoDaAba ?? 'TODOS'}
				comAbaVencendo={comAbaVencendo}
				aoTrocarAba={aba => trocar({ estado: aba === 'TODOS' ? null : aba })}
				corretores={[
					{ id: '', rotulo: 'Todos os corretores' },
					...corretores.map(c => ({ id: c.id, rotulo: c.nome })),
				]}
				corretorEscolhido={
					filtros.corretor ? (escolhido?.nome ?? 'Corretor escolhido') : 'Todos os corretores'
				}
				aoFiltrarCorretor={id => trocar({ corretor: id || null })}
				busca={texto}
				aoBuscar={fila.buscar}
				aoTrocarFiltros={trocaDaBarraDaFila(fila, trocar)}
				// o `pagina.total` é o do recorte (aba, filtros e busca); enquanto a lista relê, sem número (D-2)
				total={leitura.recarregando ? undefined : leitura.dados.pagina?.total}
				subtituloDaFila={subtituloDaFila(prazoDeContatoDias, aplicado?.ordem ?? null)}
				prazoDeContatoDias={prazoDeContatoDias}
				vazio={vazioDaFila({
					...filtros,
					estado: estadoDaAba,
					triagem: daLista?.triagem ?? null,
					atribuicao: daLista?.atribuicao ?? null,
					origem: daLista?.origem ?? null,
					credito: daLista?.credito ?? null,
				})}
				// o escolhido é o que a leitura diz ter aplicado, ou o pedido em voo enquanto a nova lê (`recorteNaTela`)
				filtros={aplicado ? filtrosDaBarra(aplicado) : undefined}
				// task 95 e o botão de 17/11: só com a API que ordena (o `recorte` traz o campo `ordem`)
				ordem={aplicado?.comOrdem ? botaoDaOrdem : undefined}
				paginacao={{ pagina: leitura.dados.pagina, aoIrPara: irParaPagina }}
				leads={leads.map(l => ({
					id: l.id,
					nome: l.cliente,
					href: l.clienteId ? `/dwhub/clientes/${l.clienteId}` : null,
					cpf: l.cpf ?? '—',
					corretor: l.corretor ?? '—',
					espera: duracaoDesde(new Date(l.esperandoDesdeEm), agora),
					estado: l.estado,
					vencendoOPrazo: l.vencendoOPrazo,
					origem: rotuloDaOrigem(l.origem),
					envioSelo: seloDoEnvio(l.envio ?? null, agora),
					envio: seloDoEnvio(l.envio ?? null, agora) ? null : textoDoEnvio(l.envio ?? null, agora),
					// a API de antes não diz se pode: sem o campo, sem a ação
					acaoDeEnvio:
						l.podeEnviar !== undefined &&
						podeEscolher &&
						podeEnviarAgora({ podeEnviar: l.podeEnviar, envio: l.envio ?? null }, agora)
							? rotuloDoEnvio(l.corretorId ?? null)
							: null,
					acaoDeVinculo: podeVincularAgora(l, agora),
					whatsapp: l.telefone ?? null,
					triagem: l.triagem
						? {
								rotulo: rotuloDaTriagem(l.triagem) as string,
								tom: tomDaTriagem(l.triagem),
								descricao: l.triagemDescricao ?? null,
								encerrada: triagemEncerrada(l.triagem),
							}
						: null,
					delegadaA: l.triagemDelegadaA?.nome ?? null,
					porFora: l.porFora === true,
					// a lista velha à vista enquanto a nova lê: as ações esperam, como as da triagem
					itensDaGerente: trocando ? [] : noLugar.itens(l),
				}))}
				aoEnviar={id => {
					// a lista velha à vista enquanto a nova lê: a ação espera, como as da triagem
					if (!trocando) abrirEnvio(id)
				}}
				enviando={enviando && envio ? envio.leadId : null}
				aoEnviarEmLote={
					podeEscolher
						? ids => {
								if (trocando) return
								setErroNaTela(undefined)
								setLote({ ids, busca: '', escolhido: null })
							}
						: undefined
				}
				aoDelegarEmLote={
					temTriagem
						? ids => {
								if (trocando) return
								setErroNaTela(undefined)
								setDelegando({
									ids,
									nome:
										ids.length > 1 ? `${ids.length} leads` : (porId(ids[0] as string)?.cliente ?? '1 lead'),
								})
							}
						: undefined
				}
				aoVincular={id => {
					if (!trocando) abrirVinculo(id)
				}}
				vinculando={vinculando && vinculo ? vinculo.leadId : null}
				vinculo={
					vinculo && doVinculo && vinculoVale
						? {
								subtitulo: doVinculo.telefone
									? `${doVinculo.cliente} · WhatsApp ${mascararTelefone(doVinculo.telefone)}`
									: doVinculo.cliente,
								sugestao: doVinculo.mesmoWhatsApp ? { nome: doVinculo.mesmoWhatsApp.nome } : null,
								escolha: vinculo.escolha,
								cpf: vinculo.cpf,
								erroDoCpf: vinculo.erroDoCpf,
								vinculando,
								erro: vinculo.erro,
								aoEscolher: escolha =>
									setVinculo(atual => (atual ? { ...atual, escolha, erro: undefined } : atual)),
								aoDigitarCpf: cpf =>
									setVinculo(atual =>
										atual
											? { ...atual, cpf: mascararCpf(cpf), erroDoCpf: undefined, erro: undefined }
											: atual,
									),
								aoCancelar: () => setVinculo(null),
								aoConfirmar: confirmarVinculo,
							}
						: undefined
				}
				envio={
					lote
						? {
								titulo: 'Enviar leads',
								subtitulo: subtituloDoLote(lote.ids.length, voceNoLote),
								busca: lote.busca,
								// o responsável de todos os marcados sai, como no envio de um lead (review da #201)
								emLote: true,
								opcoes: corretoresDoEnvio(paraEnviar, voce, lote.busca, responsavelDoLote),
								escolhido: lote.escolhido,
								semOpcoes: lote.busca.trim()
									? semResultadoDaBusca(voceNoLote)
									: 'Ninguém na equipe pode receber os leads.',
								enviando,
								erro: lote.erro,
								aoBuscar: busca =>
									setLote(atual => (atual ? { ...atual, busca, escolhido: null, erro: undefined } : atual)),
								aoEscolher: id =>
									setLote(atual => (atual ? { ...atual, escolhido: id, erro: undefined } : atual)),
								aoCancelar: () => setLote(null),
								aoConfirmar: confirmarLote,
							}
						: envio && doEnvio && envioVale
							? {
									titulo: doEnvio.corretorId ? 'Redistribuir lead' : 'Enviar lead',
									subtitulo: doEnvio.corretor
										? `${doEnvio.cliente} · hoje com ${doEnvio.corretor}`
										: `${doEnvio.cliente} · sem corretor`,
									busca: envio.busca,
									opcoes: corretoresDoEnvio(paraEnviar, voce, envio.busca, doEnvio.corretorId ?? null),
									escolhido: envio.escolhido,
									semOpcoes: envio.busca.trim()
										? semResultadoDaBusca(voceNoEnvio)
										: 'Ninguém mais na equipe pode receber o lead.',
									enviando,
									erro: envio.erro,
									aviso: avisoDaDistribuicao(doEnvio.envio, agora),
									aoBuscar: busca =>
										setEnvio(atual =>
											atual ? { ...atual, busca, escolhido: null, erro: undefined } : atual,
										),
									aoEscolher: id =>
										setEnvio(atual => (atual ? { ...atual, escolhido: id, erro: undefined } : atual)),
									aoCancelar: fecharEnvio,
									aoConfirmar: confirmarEnvio,
								}
							: undefined
				}
				triagem={
					temTriagem
						? {
								aoTriar: id => {
									const lead = porId(id)
									if (!lead || trocando) return
									setErroNaTela(undefined)
									// o CPF inteiro só aqui, no diálogo, com o botão de copiar (alterações de 06/10)
									const contato = lead.telefone ? `WhatsApp ${mascararTelefone(lead.telefone)}` : null
									triar.abrir(
										id,
										contato ? `${lead.cliente} · ${contato}` : lead.cliente,
										lead.cpfParaTriar ? mascararCpf(lead.cpfParaTriar) : undefined,
									)
								},
								aoDelegar: id => {
									const lead = porId(id)
									if (!lead || trocando) return
									setErroNaTela(undefined)
									setDelegando({ ids: [id], nome: lead.cliente })
								},
								aoRetomar: id => {
									if (!trocando) void retomarTriagem(id)
								},
								retomando: retomar.ocupada,
							}
						: undefined
				}
			/>
			{triar.dialogo}
			{novoLead.dialogo}
			<AnimatePresence>{noLugar.dialogos}</AnimatePresence>
			{delegando ? (
				<DialogoDeEscolha
					icone={UserRoundCheck}
					focoDeRetorno={regiaoDaLista}
					titulo="Delegar a triagem"
					subtitulo={`${delegando.nome} · o correspondente tria e a linha volta com o resultado`}
					campo={{ rotulo: 'Correspondente', icone: UserRoundCheck, vazio: 'Escolha o correspondente' }}
					opcoes={(correspondentes ?? []).map(c => ({ valor: c.id, rotulo: c.nome }))}
					escolhido={correspondente}
					semOpcoes="Nenhum correspondente ativo. Convide ou reative um na Equipe para delegar."
					erro={erroDaDelegacao ?? delegar.erro}
					primario={{ rotulo: 'Delegar', icone: UserRoundCheck }}
					indo={delegar.ocupada === 'delegar'}
					aoEscolher={setCorrespondente}
					aoCancelar={fecharDelegacao}
					aoConfirmar={confirmarDelegacao}
				/>
			) : null}
			<AvisoFlutuante texto={aviso?.texto ?? null} chave={aviso?.chave} aoSumir={limparAviso} />
			<ErroFlutuante texto={triar.erroNaTela ?? retomar.erro ?? noLugar.erro ?? erroNaTela} />
		</EsmaeceAoRecarregar>
	)
}
