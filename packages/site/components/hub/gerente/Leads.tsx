import {
	ArrowRight,
	BriefcaseBusiness,
	ClipboardCheck,
	Landmark,
	ListChecks,
	Megaphone,
	Send,
	UserRoundCheck,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import Link from 'next/link'
import {
	type ComponentProps,
	Fragment,
	type ReactElement,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from 'react'
import {
	type AcaoDoGerente,
	type AcoesDoGerente,
	acoesDoLeadDoGerente,
	urgenciaDoLead,
} from '@/lib/hub/acaoDaLinha'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import {
	ABA_VENCENDO,
	type EstadoNaFilaDoGerente,
	type IndicadoresDosLeads,
	indicadoresEmLinha,
} from '@/lib/hub/leadsDoGerente'
import { Abas } from '../Abas'
import { BarraDeFiltros, type DimensaoDoFiltro } from '../BarraDeFiltros'
import { Botao } from '../Botao'
import type { BotaoDeOrdemProps } from '../BotaoDeOrdem'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import type { EstadoDaTela } from '../EstadoDaTela'
import { CarregandoDoMiolo, FalhaDaLeitura } from '../EstadoDaTela'
import { LinkDeAcao } from '../LinkDeAcao'
import { type ItemDoMenu, MenuDaLinha } from '../MenuDaLinha'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { AbasDeLeads } from './AbasDeLeads'
import { DialogoDeEnvio, type DialogoDeEnvioProps } from './DialogoDeEnvio'
import { DialogoDeVinculo, type DialogoDeVinculoProps } from './DialogoDeVinculo'
import { acaoNovoLead, NAVBAR_DO_GERENTE } from './navbar'

export type AbaDosLeads = 'TODOS' | EstadoNaFilaDoGerente | typeof ABA_VENCENDO

/**
 * O selo de cada estado, como no pen (lQNyh), pelo mapa de cores da D-10: o vermelho não entra aqui. Ele é só
 * da urgência da linha (`data-urgente` e a espera, L-4), a que o Gerente precisa ver primeiro (task 53): o selo
 * segue sendo o do estado, e já não vira "Vencendo o prazo". Âmbar espera alguém; verde deu certo; azul é o
 * novo; o resto fica cinza.
 */
export const ESTADO: Record<EstadoNaFilaDoGerente, { rotulo: string; tom: TomSelo }> = {
	NOVO: { rotulo: 'Novo', tom: 'info' },
	CONTATO_PENDENTE: { rotulo: 'Contato pendente', tom: 'warn' },
	CONTATO_REALIZADO: { rotulo: 'Contato realizado', tom: 'warn' },
	EM_AVALIACAO: { rotulo: 'Em avaliação', tom: 'warn' },
	RECUPERADO: { rotulo: 'Recuperado', tom: 'green' },
}

/** As abas da A02, na ordem do pen. */
const ABAS: EstadoNaFilaDoGerente[] = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'RECUPERADO',
]

export interface LeadNaFilaDoGerente {
	id: string
	nome: string
	/**
	 * A A04 do cliente, que o Gerente abre só para ver. Nulo no lead da página de captura (task 60), que
	 * chega antes do CPF e ainda não tem cliente: o nome sai sem link.
	 */
	href: string | null
	/** Já mascarado: "•••.318.•••-••" */
	cpf: string
	/** O corretor dono da carteira; travessão sem corretor. */
	corretor: string
	/**
	 * Como está o envio a um corretor (task 63), abaixo do responsável: "Aguardando Rafael · até 14:32",
	 * "Rafael recusou". Sem envio pendente de resposta, nada.
	 */
	envio?: string | null
	/**
	 * O envio vivo (task 76), "Aguardando Rafael Lima" + "Não alterar notificação • 4 min": em texto âmbar na 2ª
	 * linha do corretor (T6, sem a caixa de antes), no lugar do texto enquanto espera o aceite. O recusado e o
	 * expirado seguem em `envio`.
	 */
	envioSelo?: { rotulo: string; apoio: string; tom: TomSelo } | null
	/**
	 * "Enviar ao corretor" (sem responsável) ou "Redistribuir"; nulo com um envio aguardando o aceite. Outro texto
	 * não é uma ação que a L-2 conheça: a linha fica sem ela.
	 */
	acaoDeEnvio?: string | null
	/** O lead da captura que pode ser vinculado ao cliente do CPF (task 75): o "Vincular", no ⋯ da linha (D-9). */
	acaoDeVinculo?: boolean
	/** "2 d" */
	espera: string
	estado: EstadoNaFilaDoGerente
	/** Em contato pendente além do prazo da G05: vem no topo e com destaque. */
	vencendoOPrazo: boolean
	/** De onde veio, já com o rótulo ("Instagram"); o lead do app e o antigo não têm. */
	origem?: string | null
	/**
	 * O WhatsApp, só dígitos (task 62). A linha do lead sem cliente (a captura) o mostra junto do nome: ali
	 * não há A04 para abrir, e é por ele que a triagem acontece.
	 */
	whatsapp?: string | null
	/** A triagem gravada (task 62), com o rótulo e o tom; nula enquanto ninguém triou. */
	triagem?: { rotulo: string; tom: TomSelo; descricao: string | null; encerrada?: boolean } | null
	/**
	 * O correspondente com quem a triagem está; nulo quando está com o Gerente. Lê-se como a L-2 (`!== null`): a
	 * string vazia é uma delegação viva (`acoesDaLinhaDoLead`).
	 */
	delegadaA?: string | null
	/**
	 * A etapa de agora veio do "Avançar para…" da gerente (21/12), sem contato registrado depois: feita por fora,
	 * registrada por ela. Sai ao lado do selo do estado.
	 */
	porFora?: boolean
	/**
	 * O que a gerente faz nesta linha no lugar do corretor e o forçar de etapa (21/12): o contato, o "Liberar", o
	 * "Sem possibilidade", o "Avançar para…" e o "Voltar para…". Vão ao ⋯, depois das ações da fila.
	 */
	itensDaGerente?: ItemDoMenu[]
}

/** Uma dimensão da barra: o que a URL escolheu (e a leitura aplicou) e as opções, sem a de "todas". */
export interface FiltroDaFila {
	escolhido: string | null
	opcoes: readonly { id: string; rotulo: string }[]
}

/**
 * Os filtros da triagem e da atribuição (task 72), da origem e do crédito (task 76): as dimensões do botão
 * "Filtrar (n)" da barra (125-A). O corretor não é uma delas (D-16). Sem eles (a API de antes, que os ignoraria),
 * a barra não tem o botão.
 */
export interface FiltrosDaFila {
	triagem: FiltroDaFila
	atribuicao: FiltroDaFila
	/** Task 76: a origem do lead e o resultado da análise de crédito; a API da 72 não os aplica. */
	origem?: FiltroDaFila
	credito?: FiltroDaFila
}

/** As dimensões da barra da A02, na ordem do pen (Z3haB): triagem, atribuição, origem e crédito. */
export function dimensoesDaFila(filtros: FiltrosDaFila | undefined): DimensaoDoFiltro[] {
	if (!filtros) return []
	return [
		{
			chave: 'triagem',
			nome: 'Triagem',
			icone: ClipboardCheck,
			todos: 'Todas as triagens',
			...filtros.triagem,
		},
		{ chave: 'atribuicao', nome: 'Atribuição', icone: Send, todos: 'Toda atribuição', ...filtros.atribuicao },
		...(filtros.origem
			? [{ chave: 'origem', nome: 'Origem', icone: Megaphone, todos: 'Toda origem', ...filtros.origem }]
			: []),
		...(filtros.credito
			? [{ chave: 'credito', nome: 'Crédito', icone: Landmark, todos: 'Todo crédito', ...filtros.credito }]
			: []),
	]
}

const semTroca = () => {}

/** O nome da região da lista (125-D3, C-22), e não o da página, que é "Leads": os e2e e o leitor de tela a acham por ele. */
const NOME_DA_FILA = 'Leads para recuperar'

/** O subtítulo fica abaixo da linha: as abas não saem do lugar na troca com a Esteira (Gabriel, 22/12). */
export function CabecalhoDaFila({ children }: { children?: ReactNode }) {
	return (
		<Cabecalho titulo="Leads">
			<AbasDeLeads ativa="lista" />
			{children}
			<p className="dwhub-cabecalho-abaixo">Quem foi bloqueado na simulação e ainda pode virar cliente</p>
		</Cabecalho>
	)
}

/**
 * As abas da barra: "Todos", a "Vencendo o prazo" na posição 1, só com a API que recorta por prazo (125-D, D-3), e uma
 * por estado. Sem `contagem` (a leitura falhou), só os rótulos. A da aba nova é a dos indicadores (`vencendoOPrazo`).
 */
const abasDaFila = (
	contagem?: Record<'TODOS' | EstadoNaFilaDoGerente, number>,
	vencendo?: { contagem?: number },
) => [
	{ id: 'TODOS', rotulo: 'Todos', ...(contagem ? { contagem: contagem.TODOS } : {}) },
	...(vencendo
		? [
				{
					id: ABA_VENCENDO,
					rotulo: 'Vencendo o prazo',
					...(vencendo.contagem !== undefined ? { contagem: vencendo.contagem } : {}),
				},
			]
		: []),
	...ABAS.map(estado => ({
		id: estado,
		rotulo: ESTADO[estado].rotulo,
		...(contagem ? { contagem: contagem[estado] } : {}),
	})),
]

/** O que o Triar, o Delegar e o Retomar fazem (task 62). Sem elas (a API de antes da 0054), a linha não os oferece. */
export interface AcoesDaTriagem {
	aoTriar: (id: string) => void
	aoDelegar: (id: string) => void
	aoRetomar: (id: string) => void
	/** O id do lead cujo "Retomar" está em andamento: o anel gira no link dele. */
	retomando?: string | null
}

export interface LeadsParaRecuperarProps {
	iniciais: string
	/** O "Novo lead" da navbar, como na visão geral (06/11: no celular, a gerente cadastrava pelo "Novo cliente"). */
	aoNovoLead?: () => void
	/** Task 118: o lead que outra gerente enviou a ela, que aceita no modo corretor (`avisoDosEnviosParaVoce`). */
	enviosParaVoce?: { titulo: string; detalhe: string; aoAtender: () => void } | null
	/** Os números da linha de indicadores sob o cabeçalho (125-D, C-20); `vencendoOPrazo` é também a contagem da aba "Vencendo o prazo". */
	indicadores: Pick<
		IndicadoresDosLeads,
		'naFila' | 'novosNaSemana' | 'vencendoOPrazo' | 'recuperadosNoMes' | 'recuperadosSobreContatados'
	>
	contagem: Record<'TODOS' | EstadoNaFilaDoGerente, number>
	abaAtiva: AbaDosLeads
	/**
	 * A aba "Vencendo o prazo" (125-D, D-3): só com a API que recorta por prazo (a chave `prazo` no `recorte`). A API de
	 * antes devolveria a fila inteira nela.
	 */
	comAbaVencendo?: boolean
	/**
	 * O seletor de corretor saiu da A02 (alterações de 01/10) e a barra não o tem (D-16: `lerFiltrosDosLeads` devolve
	 * `corretor: null` sempre). Os três campos ficam no contrato, mas nada na tela os lê.
	 */
	corretores: readonly { id: string; rotulo: string }[]
	corretorEscolhido: string
	busca: string
	/** "Vencendo o prazo de 2 dias primeiro, depois o mais antigo" */
	subtituloDaFila: string
	/** O prazo de contato da leitura (G05): a linha urgente diz "prazo era N d". Sem ele, só a faixa (L-4). */
	prazoDeContatoDias?: number | null
	/** A frase da fila vazia, pelo recorte que a esvaziou. */
	vazio: string
	leads: LeadNaFilaDoGerente[]
	aoTrocarAba?: (aba: AbaDosLeads) => void
	/** Recebe o id do corretor; vazio é todos. Sem uso na tela (D-16). */
	aoFiltrarCorretor?: (id: string) => void
	aoBuscar?: (texto: string) => void
	/**
	 * A `trocar` da barra (o ✕ do chip, o painel, o "Limpar tudo"): recebe as chaves das dimensões de `filtros` e
	 * `busca`, `null` tirando o filtro.
	 */
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	/** O `pagina.total` da leitura, para o "N de M" (M é a contagem da aba ativa); indefinido enquanto a lista relê. */
	total?: number
	/** Recebe o id do lead: abre o "Enviar lead" (task 63). */
	aoEnviar?: (id: string) => void
	/** O lead com o diálogo aberto agora: o link dele fica em andamento. */
	enviando?: string | null
	/** Aberto, o "Enviar lead" por cima da fila. */
	envio?: DialogoDeEnvioProps
	/** Recebe o id do lead da captura: abre o "Vincular ao cliente" (task 75). */
	aoVincular?: (id: string) => void
	/** O lead com o "Vincular ao cliente" aberto: o link dele fica em andamento. */
	vinculando?: string | null
	/** Aberto, o "Vincular ao cliente" por cima da fila. */
	vinculo?: DialogoDeVinculoProps
	/** Triar, delegar e retomar (task 62); sem elas, a coluna só mostra a triagem. */
	triagem?: AcoesDaTriagem
	/** Task 72: filtrar pela triagem e pela atribuição. */
	filtros?: FiltrosDaFila
	/**
	 * O botão "Mais recentes / Mais antigos" (task 95; botão de 17/11), no fim da barra de filtros. Só com a API
	 * que ordena: a de antes ignoraria o parâmetro, e o botão mostraria uma ordem que a lista não tem.
	 */
	ordem?: BotaoDeOrdemProps
	paginacao?: PaginacaoProps
	/** Recebem os leads marcados que aceitam a ação; sem os dois, a tabela não tem seleção. */
	aoDelegarEmLote?: (ids: string[]) => void
	aoEnviarEmLote?: (ids: string[]) => void
}

/**
 * A L-2 da linha do lead: o que a linha oferece como botão cheio e o que vai ao ⋯. A entrada é a de hoje
 * (`gerente/Leads.tsx`, a triagem, a delegação, o envio e o vínculo da linha), e nenhum campo é lido como
 * verdadeiro/falso quando a L-2 o lê por `null`: `delegadaA ''` é uma delegação viva, como em `acoesDoLeadDoGerente`.
 */
export function acoesDaLinhaDoLead(lead: LeadNaFilaDoGerente, temTriagem: boolean): AcoesDoGerente {
	return acoesDoLeadDoGerente({
		temTriagem,
		triagem: lead.triagem ? { encerrada: lead.triagem.encerrada === true } : null,
		delegadaA: lead.delegadaA ?? null,
		acaoDeEnvio:
			lead.acaoDeEnvio === 'Enviar ao corretor' || lead.acaoDeEnvio === 'Redistribuir'
				? lead.acaoDeEnvio
				: null,
		acaoDeVinculo: lead.acaoDeVinculo === true,
	})
}

const oferece = (acoes: AcoesDoGerente, acao: AcaoDoGerente) =>
	acoes.principal === acao || acoes.menu.includes(acao)

/**
 * A A02 com a leitura da lista falhada (matriz de estados da 125-A): a mesma tela, com a barra de filtros no lugar de
 * sempre e a falha da leitura no lugar da fila. Os chips ficam à vista para desfazer o filtro que causou a falha. Sem
 * a leitura não há contagem: as abas ficam só com o rótulo, e o rodapé do painel diz "Não foi possível contar".
 *
 * É o mesmo componente da fila (`LeadsParaRecuperar`, com `erro`), e não outro: a barra tem de seguir montada na
 * troca entre a fila e a falha, ou o painel aberto some e o foco do ✕ e da busca cai no `body`.
 */
export interface LeituraFalhaDaFilaProps
	extends Pick<
		LeadsParaRecuperarProps,
		| 'abaAtiva'
		| 'comAbaVencendo'
		| 'busca'
		| 'filtros'
		| 'ordem'
		| 'aoTrocarAba'
		| 'aoTrocarFiltros'
		| 'aoBuscar'
	> {
	navbar: ComponentProps<typeof EstadoDaTela>['navbar']
	/** A falha da leitura; `null` é a leitura que corre depois de a barra ter aparecido (o `carregando` entre a falha e a fila). */
	erro: Error | null
}

/**
 * Quem vai em cada lote: só o marcado que ainda está na lista (o que saiu do recorte não vai), e só o que a
 * linha também deixaria — "Delegar" (a L-2: triagem ligada, sem triagem e sem delegação viva) e "Enviar" com a
 * ação na linha.
 */
export function leadsDoLote(
	leads: readonly LeadNaFilaDoGerente[],
	marcados: ReadonlySet<string>,
	comTriagem: boolean,
): { paraDelegar: LeadNaFilaDoGerente[]; paraEnviar: LeadNaFilaDoGerente[] } {
	const naLista = leads.filter(lead => marcados.has(lead.id))
	return {
		paraDelegar: naLista.filter(lead => oferece(acoesDaLinhaDoLead(lead, comTriagem), 'DELEGAR')),
		paraEnviar: naLista.filter(lead => lead.acaoDeEnvio),
	}
}

/**
 * O foco que a linha perdeu: a ação tirou da página o botão (ou o ⋯) que o tinha (o Retomar e o Enviar tiram o
 * próprio botão), ou a releitura de 30 s tirou a linha, e o navegador o deixa no `body`. A região da lista
 * (`tabIndex={-1}`) o recebe, sem rolar a página (C-14, #280). Separado do componente para o teste não precisar de
 * DOM. Não mexe se o elemento ainda está na página, ou se o foco já está noutro lugar (o diálogo).
 */
export function devolverOFocoARegiao({
	ultimo,
	ativo,
	corpo,
	regiao,
}: {
	ultimo: { isConnected: boolean } | null
	ativo: unknown
	corpo: unknown
	regiao: { focus(opcoes?: FocusOptions): void } | null
}): boolean {
	if (!ultimo || ultimo.isConnected || ativo !== corpo || !regiao) return false
	regiao.focus({ preventScroll: true })
	return true
}

/**
 * O que falta do prazo do envio vivo, "4 min": o `apoio` do `seloDoEnvio` é "Não alterar notificação • 4 min", e a
 * linha do corretor diz só o tempo (T6, C-11). Sem o ponto de separação, o `apoio` inteiro.
 */
export function tempoDoEnvio(apoio: string): string {
	return apoio.split(' • ').at(-1) ?? apoio
}

/**
 * A tela da leitura falhada, para o `LeadsParaRecuperar` com `erro`. Os filhos do `TelaHub` seguem as posições da fila
 * (cabeçalho, indicadores em linha, envios para você, barra, miolo, diálogos), com `null` onde a fila tem o que não há
 * sem leitura: a barra é o 4º, nos dois, e só o miolo troca. Sem leitura não há número: a linha de indicadores não
 * aparece na falha. Sem hook aqui: quem chama é o `LeadsParaRecuperar`, que guarda a seleção do lote e o vigia do foco,
 * antes de chamar esta.
 */
function telaDaLeituraFalhada({ navbar, erro, ...barra }: LeituraFalhaDaFilaProps) {
	// como o carregando e o erro de sempre (`EstadoDaTela`): a ação da navbar aparece, mas desenhada desabilitada
	const acao = navbar.acao
		? {
				rotulo: navbar.acao.rotulo,
				icone: navbar.acao.icone,
				iconeNoCelular: navbar.acao.iconeNoCelular,
				desabilitado: true as const,
			}
		: undefined
	return (
		<TelaHub navbar={{ ...navbar, acao }}>
			<CabecalhoDaFila />
			{null}
			{null}
			<BarraDeFiltros
				abas={
					<Abas
						ativa={barra.abaAtiva}
						aoTrocar={aba => barra.aoTrocarAba?.(aba as AbaDosLeads)}
						abas={abasDaFila(undefined, barra.comAbaVencendo ? {} : undefined)}
						// sete abas com a "Vencendo o prazo": a lista rola por dentro (como na B02) e a página não rola de lado
						rolaSempre={barra.comAbaVencendo}
					/>
				}
				dimensoes={dimensoesDaFila(barra.filtros)}
				aoTrocar={barra.aoTrocarFiltros ?? semTroca}
				busca={{
					placeholder: 'Buscar por nome ou CPF',
					valor: barra.busca,
					aoMudar: barra.aoBuscar ?? semTroca,
				}}
				total={{ erro: erro !== null, unidade: ['lead', 'leads'] }}
				ordem={barra.ordem}
			/>
			{erro ? <FalhaDaLeitura erro={erro} /> : <CarregandoDoMiolo />}
			{null}
			{null}
		</TelaHub>
	)
}

/**
 * A02 · Leads para recuperar, do Gerente (usvJ9; task 53). A fila da imobiliária inteira: "Registrar
 * contato" e "Liberar" são do corretor na B02 (decisão 11); a triagem é do Gerente (task 62). A linha abre o
 * cliente. Desde a 125-B a linha tem hierarquia: o nome com origem, WhatsApp e CPF na 2ª linha; a Situação com o
 * estado e a triagem em texto; a espera, urgente quando vence o prazo; e uma ação cheia, com o resto no ⋯
 * (L-2). A coluna de ações só aparece quando alguma linha tem ação.
 *
 * Com `erro` (a leitura da lista falhou), a mesma tela com a falha no lugar da fila: os filhos do `TelaHub` ficam nas
 * mesmas posições, e é isso que mantém a `BarraDeFiltros` montada na troca entre a fila e a falha.
 */
export function LeadsParaRecuperar(props: LeituraFalhaDaFilaProps): ReactElement
export function LeadsParaRecuperar(props: LeadsParaRecuperarProps): ReactElement
export function LeadsParaRecuperar(entrada: LeadsParaRecuperarProps | LeituraFalhaDaFilaProps) {
	const [selecionando, setSelecionando] = useState(false)
	const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set())

	/**
	 * A região da lista recebe o foco quando o botão ou o ⋯ que o tinha sai da página (C-14, #280): a ação da linha
	 * que o tira (Retomar, Enviar), a releitura de 30 s que tira a linha, e os diálogos e o menu, que devolvem o
	 * foco ao `focoDeRetorno` quando quem os abriu saiu. Os hooks vêm antes da tela da falha: a fila e a falha são o
	 * mesmo componente montado, e a troca entre elas não pode mudar quantos hooks ele chama. Na falha não há região
	 * (`regiao.current` nulo), e o vigia não age.
	 */
	const regiao = useRef<HTMLDivElement>(null)
	const ultimoFoco = useRef<HTMLElement | null>(null)
	useEffect(() => {
		// o que tem o foco dentro da região; a própria região, ou o que está fora dela, não é "o que a linha perdeu"
		const aoFocar = (evento: FocusEvent) => {
			const alvo = evento.target instanceof HTMLElement ? evento.target : null
			ultimoFoco.current = alvo && alvo !== regiao.current && regiao.current?.contains(alvo) ? alvo : null
		}
		document.addEventListener('focusin', aoFocar)
		return () => document.removeEventListener('focusin', aoFocar)
	}, [])
	useEffect(() => {
		const ultimo = ultimoFoco.current
		if (
			devolverOFocoARegiao({
				ultimo,
				ativo: document.activeElement,
				corpo: document.body,
				regiao: regiao.current,
			})
		) {
			ultimoFoco.current = null
		} else if (ultimo?.isConnected && document.activeElement !== ultimo) {
			// o foco foi para outro lugar com o elemento ainda na página: ele já não é o que a linha perdeu
			ultimoFoco.current = null
		}
	})

	// chamada, e não montada como componente: um elemento a mais no caminho remontaria a barra
	if ('erro' in entrada) return telaDaLeituraFalhada(entrada)
	const props = entrada
	const { contagem } = props
	const comLote = !!(props.aoDelegarEmLote || props.aoEnviarEmLote)
	const { paraDelegar, paraEnviar } = leadsDoLote(props.leads, marcados, !!props.triagem)
	const comCaixa = comLote && selecionando
	const linhas = props.leads.map(lead => ({
		lead,
		acoes: acoesDaLinhaDoLead(lead, !!props.triagem),
		urgencia: urgenciaDoLead(lead.vencendoOPrazo, props.prazoDeContatoDias),
	}))
	const comAcoes = linhas.some(
		({ lead, acoes }) =>
			acoes.principal !== null || acoes.menu.length > 0 || (lead.itensDaGerente?.length ?? 0) > 0,
	)
	const focoDeRetorno = () => regiao.current

	function marcar(id: string) {
		setMarcados(atual => {
			const novo = new Set(atual)
			if (novo.has(id)) novo.delete(id)
			else novo.add(id)
			return novo
		})
	}

	function sairDaSelecao() {
		setSelecionando(false)
		setMarcados(new Set())
	}

	/** O lote vai para o diálogo da tela conectada; a seleção acaba aqui. */
	function emLote(acao: ((ids: string[]) => void) | undefined, leads: LeadNaFilaDoGerente[]) {
		if (!acao || leads.length === 0) return
		acao(leads.map(lead => lead.id))
		sairDaSelecao()
	}
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_GERENTE,
				ativa: 'leads',
				iniciais: props.iniciais,
				...(props.aoNovoLead ? { acao: acaoNovoLead(props.aoNovoLead) } : {}),
			}}
		>
			<CabecalhoDaFila>
				{/* o follow-up mensal (task 71): os clientes que não seguiram, fora desta fila; a A02 não tem régua */}
				<Link className="dwhub-cabecalho-atalho" href="/dwhub/follow-ups">
					Follow-up mensal
				</Link>
			</CabecalhoDaFila>
			{/* 125-D (C-20): os três cartões viraram uma linha de texto, logo abaixo do cabeçalho (pen LrjjM) */}
			<IndicadoresEmLinha indicadores={props.indicadores} />
			{props.enviosParaVoce ? <CartaoDeEnviosParaVoce {...props.enviosParaVoce} /> : null}
			{/*
			  A barra de filtros (125-A, C-2): as abas na 1ª linha; a busca, o "Filtrar (n)", os chips, o "N de M" e a
			  ordem na de baixo. O "Selecionar" do lote é o `extra`; com a seleção ligada, as ações do lote (Delegar,
			  Enviar, Cancelar) ficam onde estavam, à direita das abas.
			*/}
			<BarraDeFiltros
				abas={
					<Abas
						ativa={props.abaAtiva}
						aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDosLeads)}
						abas={abasDaFila(
							contagem,
							props.comAbaVencendo ? { contagem: props.indicadores.vencendoOPrazo } : undefined,
						)}
						// sete abas com a "Vencendo o prazo": a lista rola por dentro (como na B02) e a página não rola de lado
						rolaSempre={props.comAbaVencendo}
					>
						{comLote && selecionando ? (
							<div className="dwhub-filtros" data-slot="acoes-em-lote">
								{props.aoDelegarEmLote && props.triagem ? (
									<Botao
										variante="secundario"
										icone={UserRoundCheck}
										desabilitado={paraDelegar.length === 0}
										dica={paraDelegar.length === 0 ? 'Marque leads ainda não delegados' : undefined}
										aoClicar={() => emLote(props.aoDelegarEmLote, paraDelegar)}
									>
										{`Delegar (${paraDelegar.length})`}
									</Botao>
								) : null}
								{props.aoEnviarEmLote ? (
									<Botao
										variante="primario"
										icone={Send}
										desabilitado={paraEnviar.length === 0}
										dica={paraEnviar.length === 0 ? 'Marque leads que podem ser enviados' : undefined}
										aoClicar={() => emLote(props.aoEnviarEmLote, paraEnviar)}
									>
										{`Enviar para corretor (${paraEnviar.length})`}
									</Botao>
								) : null}
								<Botao variante="secundario" aoClicar={sairDaSelecao}>
									Cancelar
								</Botao>
							</div>
						) : null}
					</Abas>
				}
				dimensoes={dimensoesDaFila(props.filtros)}
				aoTrocar={props.aoTrocarFiltros ?? semTroca}
				busca={{
					placeholder: 'Buscar por nome ou CPF',
					valor: props.busca,
					aoMudar: props.aoBuscar ?? semTroca,
				}}
				total={{
					total: props.total,
					// o "de M" é a contagem da aba: na "Vencendo o prazo", a dos indicadores (a aba não tem contagem na leitura)
					daAba:
						props.abaAtiva === ABA_VENCENDO ? props.indicadores.vencendoOPrazo : contagem[props.abaAtiva],
					unidade: ['lead', 'leads'],
				}}
				ordem={props.ordem}
				extra={
					comLote && !selecionando ? (
						<div className="dwhub-filtros" data-slot="acoes-em-lote">
							<Botao variante="secundario" icone={ListChecks} aoClicar={() => setSelecionando(true)}>
								{/* no celular só o ícone; o texto segue lido por leitor de tela */}
								<span className="dwhub-texto-so-icone-no-celular">Selecionar</span>
							</Botao>
						</div>
					) : undefined
				}
			/>
			{/* 125-D3 (C-22): sem o painel interno, a região da lista leva o nome da fila e a nota é o subtítulo dela */}
			<section className="dwhub-lista-da-tela" aria-label={NOME_DA_FILA}>
				<p className="dwhub-lista-da-tela-nota" data-slot="nota-da-lista">
					{props.subtituloDaFila}
				</p>
				<div className="dwhub-lista-da-tela-cartao">
					{/* a região que recebe o foco quando a ação ou a releitura tira o botão que o tinha (C-14, #280) */}
					<div ref={regiao} tabIndex={-1} data-slot="regiao-da-lista">
						<Tabela
							// alterações de 01/10: mais compacta que o 13 do pen
							respiro={10}
							vazio={props.vazio}
							colunas={[
								...(comCaixa ? [{ rotulo: '', largura: 40, selecao: true }] : []),
								// o nome com a sobra (125-B, C-11): a triagem saiu da coluna própria e foi à Situação
								{ rotulo: 'LEAD', papel: 'titulo', destaque: true },
								{ rotulo: 'SITUAÇÃO', papel: 'estado', largura: 180 },
								{ rotulo: 'CORRETOR', papel: 'contexto', largura: 180 },
								{ rotulo: 'ESPERA', papel: 'numero', largura: 100 },
								...(comAcoes ? [{ rotulo: 'AÇÕES', papel: 'acao' as const, largura: 220, acoes: true }] : []),
							]}
							linhas={linhas.map(({ lead, acoes, urgencia }) => ({
								id: lead.id,
								href: lead.href ?? undefined,
								urgente: urgencia.urgente,
								celulas: [
									...(comCaixa
										? [
												<input
													key="marcar"
													type="checkbox"
													data-slot="marcar-lead"
													aria-label={`Marcar ${lead.nome}`}
													checked={marcados.has(lead.id)}
													onChange={() => marcar(lead.id)}
												/>,
											]
										: []),
									<Fragment key="nome">
										<NomeDoLead lead={lead} />
										<SegundaLinhaDoLead lead={lead} />
									</Fragment>,
									<span key="estado" className="dwhub-celula-em-duas-linhas">
										<span>
											<Selo tom={ESTADO[lead.estado].tom}>{ESTADO[lead.estado].rotulo}</Selo>
											{lead.porFora ? (
												<span
													className="dwhub-triagem-vazia"
													data-slot="por-fora"
													title="Etapa feita por fora, registrada pela gerente"
												>
													{' · feito por fora'}
												</span>
											) : null}
										</span>
										<TriagemEmTexto lead={lead} />
									</span>,
									lead.envioSelo || lead.envio ? (
										<span key="corretor" className="dwhub-celula-em-duas-linhas">
											<span>{lead.corretor}</span>
											<span data-slot="segunda-linha">
												{lead.envioSelo ? (
													// task 76 e T6: "Aguardando <nome> · <tempo>" em texto âmbar, sem a caixa de antes
													<span className="dwhub-envio-em-texto" data-slot="envio-aguardando">
														{`${lead.envioSelo.rotulo} · ${tempoDoEnvio(lead.envioSelo.apoio)}`}
													</span>
												) : (
													lead.envio
												)}
											</span>
										</span>
									) : (
										lead.corretor
									),
									// L-4: a espera em vermelho com o "prazo era N d"; a faixa da borda é do `data-urgente` da linha
									urgencia.urgente ? (
										<span key="espera" className="dwhub-celula-em-duas-linhas">
											<span className="dwhub-espera-vencida" data-slot="espera-vencida">
												{lead.espera}
											</span>
											{urgencia.prazoEraDias !== null ? (
												<span className="dwhub-prazo-era" data-slot="segunda-linha">
													{`prazo era ${urgencia.prazoEraDias} d`}
												</span>
											) : null}
										</span>
									) : (
										lead.espera
									),
									...(comAcoes
										? [
												<Fragment key="acoes">
													{acoes.principal ? (
														<BotaoPrincipal
															key={acoes.principal}
															acao={acoes.principal}
															lead={lead}
															props={props}
														/>
													) : null}
													{acoes.menu.length > 0 || (lead.itensDaGerente?.length ?? 0) > 0 ? (
														<MenuDaLinha
															nome={lead.nome}
															itens={[
																...itensDoMenu(acoes.menu, lead, props),
																...(lead.itensDaGerente ?? []),
															]}
															focoDeRetorno={focoDeRetorno}
														/>
													) : null}
												</Fragment>,
											]
										: []),
								],
							}))}
						/>
					</div>
					{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
				</div>
			</section>
			<AnimatePresence>
				{props.envio ? <DialogoDeEnvio {...props.envio} focoDeRetorno={focoDeRetorno} /> : null}
			</AnimatePresence>
			<AnimatePresence>
				{props.vinculo ? <DialogoDeVinculo {...props.vinculo} focoDeRetorno={focoDeRetorno} /> : null}
			</AnimatePresence>
		</TelaHub>
	)
}

/** O nome com o link da A04; sem cliente (o lead da captura), o nome sem link. */
function NomeDoLead({ lead }: { lead: LeadNaFilaDoGerente }) {
	if (lead.href)
		return (
			<Link className="dwhub-celula-link" href={lead.href}>
				{lead.nome}
			</Link>
		)
	return <span>{lead.nome}</span>
}

/**
 * A 2ª linha do nome (C-11, D-7): a origem, o WhatsApp e o CPF mascarado, como a máscara de hoje. O WhatsApp só no
 * lead da captura (task 62): ali não há A04 para abrir, e é o contato de quem tria. Cada parte só entra se existe;
 * sem nenhuma, a linha não tem 2ª linha.
 */
function SegundaLinhaDoLead({ lead }: { lead: LeadNaFilaDoGerente }) {
	const partes: ParteDaSegundaLinha[] = []
	if (lead.origem)
		partes.push({ id: 'origem', no: <span data-slot="origem-do-lead">{lead.origem}</span>, inteira: true })
	if (!lead.href && lead.whatsapp)
		partes.push({
			id: 'whatsapp',
			no: <BotaoWhatsApp telefone={lead.whatsapp} forma="link" de={lead.nome} />,
			inteira: true,
		})
	if (lead.cpf && lead.cpf !== '—')
		partes.push({
			id: 'cpf',
			no: <span data-slot="cpf-do-lead">{`CPF ${lead.cpf}`}</span>,
			inteira: true,
		})
	if (partes.length === 0) return null
	return <span data-slot="segunda-linha">{partesDaSegundaLinha(partes)}</span>
}

/**
 * Uma parte da 2ª linha do nome (D-7): a origem, o WhatsApp, o CPF mascarado, a unidade… `inteira` marca a de
 * tamanho fixo ou curto (o CPF mascarado, o telefone, a origem, que é rótulo de lista fechada): o CSS a deixa
 * numa linha só. A de texto livre (a unidade, "corresp. <nome>") fica sem a marca e quebra entre as palavras.
 */
export interface ParteDaSegundaLinha {
	id: string
	no: ReactNode
	inteira?: boolean
}

/**
 * As partes da 2ª linha do nome (125-BC-fix4, 125-BC-fix5): cada uma num `[data-parte]`. A `inteira` vai em
 * `data-parte="inteira"`, que o CSS deixa em `nowrap` (o CPF mascarado partia no hífen a 901 px); a livre vai em
 * `data-parte="livre"` e quebra entre as palavras dentro da coluna (a unidade sem teto de tamanho vazava dela). O "·"
 * vai no fim da parte de antes, com espaço não separável antes dele, nas duas: nunca abre uma linha. O espaço entre
 * as partes é o ponto de quebra. É de todas as listas com nome e 2ª linha (A02, B02, A03/D04, B04).
 */
export function partesDaSegundaLinha(partes: readonly ParteDaSegundaLinha[]): ReactNode {
	return partes.map(({ id, no, inteira }, i) => (
		<Fragment key={id}>
			{i > 0 ? ' ' : null}
			<span data-parte={inteira ? 'inteira' : 'livre'}>
				{no}
				{i < partes.length - 1 ? '\u{a0}·' : null}
			</span>
		</Fragment>
	))
}

/**
 * A triagem da linha (task 62), na 2ª linha da Situação (T5): o resultado em texto com ponto no tom dele (a
 * descrição no `title`; o ponto é uma forma de 7 px, não texto), e com quem ela está. O lead sem triagem se destaca
 * em azul (task 79). As ações da triagem (Triar, Delegar, Retomar) são da coluna de ações.
 */
function TriagemEmTexto({ lead }: { lead: LeadNaFilaDoGerente }) {
	const { rotulo, tom, descricao } = lead.triagem ?? {
		rotulo: 'Não triado',
		tom: 'info' as const,
		descricao: null,
	}
	return (
		<span data-slot="segunda-linha">
			<span data-slot="triagem-do-lead" data-tom={tom} title={descricao ?? undefined}>
				{/* 125-BC-fix7: o ponto é o `::before` do CSS (uma forma de 7 px, como o do selo), não o caractere "●" */}
				<span className="dwhub-triagem-ponto" aria-hidden="true" />
				{rotulo}
			</span>
			{/* `!== null`, como a L-2: a string vazia é uma delegação viva */}
			{(lead.delegadaA ?? null) !== null ? (
				<span className="dwhub-triagem-vazia">{` · com ${lead.delegadaA}`}</span>
			) : null}
		</span>
	)
}

/** O botão cheio da linha (L-2): uma só por linha, Retomar, Enviar ou Triar. Trocar de ação troca o botão (`key`). */
function BotaoPrincipal({
	acao,
	lead,
	props,
}: {
	acao: AcaoDoGerente
	lead: LeadNaFilaDoGerente
	props: LeadsParaRecuperarProps
}) {
	if (acao === 'RETOMAR')
		return (
			<LinkDeAcao
				forma="botao"
				destaque
				carregando={props.triagem?.retomando === lead.id}
				aoClicar={() => props.triagem?.aoRetomar(lead.id)}
			>
				Retomar
			</LinkDeAcao>
		)
	if (acao === 'ENVIAR')
		return (
			<LinkDeAcao
				forma="botao"
				destaque
				icone={Send}
				carregando={props.enviando === lead.id}
				aoClicar={() => props.aoEnviar?.(lead.id)}
			>
				{ROTULO_DA_ACAO.ENVIAR}
			</LinkDeAcao>
		)
	return (
		<LinkDeAcao forma="botao" destaque aoClicar={() => props.triagem?.aoTriar(lead.id)}>
			{ROTULO_DA_ACAO.TRIAR}
		</LinkDeAcao>
	)
}

const ROTULO_DA_ACAO: Record<AcaoDoGerente, string> = {
	TRIAR: 'Triar',
	DELEGAR: 'Delegar',
	RETOMAR: 'Retomar',
	ENVIAR: 'Enviar ao corretor',
	REDISTRIBUIR: 'Redistribuir',
	VINCULAR: 'Vincular',
}

/** Os itens do ⋯ (D-9), na ordem da L-2. A ação é a de hoje: o mesmo diálogo, a mesma rota. */
function itensDoMenu(
	menu: readonly AcaoDoGerente[],
	lead: LeadNaFilaDoGerente,
	props: LeadsParaRecuperarProps,
): ItemDoMenu[] {
	const executar: Record<AcaoDoGerente, () => void> = {
		TRIAR: () => props.triagem?.aoTriar(lead.id),
		DELEGAR: () => props.triagem?.aoDelegar(lead.id),
		RETOMAR: () => props.triagem?.aoRetomar(lead.id),
		ENVIAR: () => props.aoEnviar?.(lead.id),
		REDISTRIBUIR: () => props.aoEnviar?.(lead.id),
		VINCULAR: () => props.aoVincular?.(lead.id),
	}
	return menu.map(acao => ({ id: acao, rotulo: ROTULO_DA_ACAO[acao], aoEscolher: executar[acao] }))
}

/**
 * Os indicadores da fila numa linha de texto (125-D, C-20; pen LrjjM): "34 na fila · 8 novos esta semana · 4 vencendo o
 * prazo · 19 recuperados no mês (56%)". O número em negrito, o rótulo ao lado, o "·" entre os trechos; só o "vencendo o
 * prazo" com lead leva o número em vermelho. O "·" é decoração (`aria-hidden`): o leitor de tela lê os quatro trechos.
 */
function IndicadoresEmLinha({ indicadores }: Pick<LeadsParaRecuperarProps, 'indicadores'>) {
	return (
		<p className="dwhub-indicadores-em-linha" data-slot="indicadores-em-linha">
			{indicadoresEmLinha(indicadores).map((trecho, i) => (
				<Fragment key={trecho.rotulo}>
					{/* os espaços não aparecem (item de flex), mas o texto copiado sai "34 na fila · 8 novos…" */}
					{i > 0 ? (
						<>
							{' '}
							<span className="dwhub-indicadores-em-linha-separador" aria-hidden="true">
								·
							</span>{' '}
						</>
					) : null}
					<span>
						<strong
							className="dwhub-indicadores-em-linha-numero"
							data-urgente={trecho.urgente ? '' : undefined}
						>
							{trecho.numero}
						</strong>{' '}
						{trecho.rotulo}
					</span>
				</Fragment>
			))}
		</p>
	)
}

/**
 * O lead enviado a ela por outra gerente (task 118): o aceite é na B02, no modo corretor, e o link do aviso traz a
 * gerente para cá. O cartão da visão geral (`CartaoDePreAprovacoes`) como molde, em botão: entra no modo, sem API.
 */
function CartaoDeEnviosParaVoce({
	titulo,
	detalhe,
	aoAtender,
}: {
	titulo: string
	detalhe: string
	aoAtender: () => void
}) {
	return (
		<button
			type="button"
			className="dwhub-cartao-pre-aprovacoes"
			data-slot="envios-para-voce"
			onClick={aoAtender}
		>
			<span className="dwhub-cartao-pre-aprovacoes-icone">
				<BriefcaseBusiness size={22} />
			</span>
			<span className="dwhub-cartao-pre-aprovacoes-copy">
				<strong>{titulo}</strong>
				<span>{detalhe}</span>
			</span>
			<span className="dwhub-cartao-pre-aprovacoes-acao">
				Atender como corretor
				<ArrowRight size={18} />
			</span>
		</button>
	)
}
