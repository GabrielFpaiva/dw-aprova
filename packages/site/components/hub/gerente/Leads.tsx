import {
	AlarmClock,
	ArrowRight,
	BriefcaseBusiness,
	ClipboardCheck,
	Landmark,
	ListChecks,
	Megaphone,
	PhoneCall,
	Send,
	UserRoundCheck,
	UsersRound,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import Link from 'next/link'
import { type ComponentProps, type ReactElement, useState } from 'react'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import type { EstadoNaFilaDoGerente } from '@/lib/hub/leadsDoGerente'
import { Abas } from '../Abas'
import { BarraDeFiltros, type DimensaoDoFiltro } from '../BarraDeFiltros'
import { Botao } from '../Botao'
import type { BotaoDeOrdemProps } from '../BotaoDeOrdem'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import type { EstadoDaTela } from '../EstadoDaTela'
import { CarregandoDoMiolo, FalhaDaLeitura } from '../EstadoDaTela'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { DialogoDeEnvio, type DialogoDeEnvioProps } from './DialogoDeEnvio'
import { DialogoDeVinculo, type DialogoDeVinculoProps } from './DialogoDeVinculo'
import { acaoNovoLead, NAVBAR_DO_GERENTE } from './navbar'

export type AbaDosLeads = 'TODOS' | EstadoNaFilaDoGerente

/**
 * O selo de cada estado, como no pen (lQNyh). O "Contato pendente" dentro do prazo fica em `warn`: o
 * `danger` é do vencendo o prazo, que é o que o Gerente precisa ver primeiro (task 53).
 */
const ESTADO: Record<EstadoNaFilaDoGerente, { rotulo: string; tom: TomSelo }> = {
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
	 * O envio vivo como selo (task 76), "Aguardando Rafael Lima" + "Não alterar notificação • 4 min": no lugar do texto enquanto espera o
	 * aceite. Fora do pen, sem a régua de fidelidade. O recusado e o expirado seguem em `envio`.
	 */
	envioSelo?: { rotulo: string; apoio: string; tom: TomSelo } | null
	/** "Enviar" (sem responsável) ou "Redistribuir"; nulo com um envio aguardando o aceite. */
	acaoDeEnvio?: string | null
	/** O lead da captura que pode ser vinculado ao cliente do CPF (task 75): o "Vincular" na coluna AÇÕES. */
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
	/** O correspondente com quem a triagem está; nulo quando está com o Gerente. */
	delegadaA?: string | null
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

const TITULO_DA_FILA = 'Leads para recuperar'
const SUBTITULO_DA_FILA = 'Quem foi bloqueado na simulação e ainda pode virar cliente'

/** As abas da barra: "Todos" e uma por estado. Sem `contagem` (a leitura falhou), só os rótulos. */
const abasDaFila = (contagem?: Record<AbaDosLeads, number>) => [
	{ id: 'TODOS', rotulo: 'Todos', ...(contagem ? { contagem: contagem.TODOS } : {}) },
	...ABAS.map(estado => ({
		id: estado,
		rotulo: ESTADO[estado].rotulo,
		...(contagem ? { contagem: contagem[estado] } : {}),
	})),
]

/** O que a coluna TRIAGEM faz (task 62). Sem ela (a API de antes da 0054), a coluna não tem ação. */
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
	naFila: { valor: number; detalhe: string }
	contatoPendente: { valor: number; detalhe: string }
	recuperadosNoMes: { valor: number; detalhe: string }
	contagem: Record<AbaDosLeads, number>
	abaAtiva: AbaDosLeads
	/**
	 * O seletor de corretor saiu da A02 (alterações de 01/10) e a barra não o tem (D-16: `lerFiltrosDosLeads` devolve
	 * `corretor: null` sempre). Os três campos ficam no contrato, mas nada na tela os lê.
	 */
	corretores: readonly { id: string; rotulo: string }[]
	corretorEscolhido: string
	busca: string
	/** "Vencendo o prazo de 2 dias primeiro, depois o mais antigo" */
	subtituloDaFila: string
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
		'abaAtiva' | 'busca' | 'filtros' | 'ordem' | 'aoTrocarAba' | 'aoTrocarFiltros' | 'aoBuscar'
	> {
	navbar: ComponentProps<typeof EstadoDaTela>['navbar']
	/** A falha da leitura; `null` é a leitura que corre depois de a barra ter aparecido (o `carregando` entre a falha e a fila). */
	erro: Error | null
}

/**
 * Quem vai em cada lote: só o marcado que ainda está na lista (o que saiu do recorte não vai), e só o que a
 * linha também deixaria — "Delegar" sem triagem nem delegação viva, com a triagem ligada, e "Enviar" com a
 * ação na linha.
 */
export function leadsDoLote(
	leads: readonly LeadNaFilaDoGerente[],
	marcados: ReadonlySet<string>,
	comTriagem: boolean,
): { paraDelegar: LeadNaFilaDoGerente[]; paraEnviar: LeadNaFilaDoGerente[] } {
	const naLista = leads.filter(lead => marcados.has(lead.id))
	return {
		paraDelegar: comTriagem ? naLista.filter(lead => !lead.triagem && !lead.delegadaA) : [],
		paraEnviar: naLista.filter(lead => lead.acaoDeEnvio),
	}
}

/**
 * A tela da leitura falhada, para o `LeadsParaRecuperar` com `erro`. Os filhos do `TelaHub` seguem as posições da fila
 * (cabeçalho, envios para você, indicadores, barra, miolo, diálogos), com `null` onde a fila tem o que não há sem
 * leitura: a barra é o 4º, nos dois, e só o miolo troca. Sem `useState` aqui: quem chama é o `LeadsParaRecuperar`, que
 * guarda a seleção do lote.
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
			<Cabecalho titulo={TITULO_DA_FILA} subtitulo={SUBTITULO_DA_FILA} />
			{null}
			{null}
			<BarraDeFiltros
				abas={
					<Abas
						ativa={barra.abaAtiva}
						aoTrocar={aba => barra.aoTrocarAba?.(aba as AbaDosLeads)}
						abas={abasDaFila()}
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
 * contato" e "Liberar" são do corretor na B02 (decisão 11); a triagem é do Gerente (task 62), na coluna
 * que era o "Motivo do bloqueio" — sem fonte desde que o Serasa saiu do fluxo (task 58). A linha abre o
 * cliente. Desde a task 63 o Gerente envia o lead a um corretor ("Enviar"/"Redistribuir", coluna AÇÕES,
 * fora do pen): a coluna só aparece quando alguma linha tem a ação, e sem ela a tabela fica como no pen.
 *
 * Com `erro` (a leitura da lista falhou), a mesma tela com a falha no lugar da fila: os filhos do `TelaHub` ficam nas
 * mesmas posições, e é isso que mantém a `BarraDeFiltros` montada na troca entre a fila e a falha.
 */
export function LeadsParaRecuperar(props: LeituraFalhaDaFilaProps): ReactElement
export function LeadsParaRecuperar(props: LeadsParaRecuperarProps): ReactElement
export function LeadsParaRecuperar(entrada: LeadsParaRecuperarProps | LeituraFalhaDaFilaProps) {
	const [selecionando, setSelecionando] = useState(false)
	const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set())
	// chamada, e não montada como componente: um elemento a mais no caminho remontaria a barra
	if ('erro' in entrada) return telaDaLeituraFalhada(entrada)
	const props = entrada
	const { contagem } = props
	const comAcoes = props.leads.some(lead => lead.acaoDeEnvio || lead.acaoDeVinculo)
	const comLote = !!(props.aoDelegarEmLote || props.aoEnviarEmLote)
	const { paraDelegar, paraEnviar } = leadsDoLote(props.leads, marcados, !!props.triagem)
	const comCaixa = comLote && selecionando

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
			<Cabecalho titulo={TITULO_DA_FILA} subtitulo={SUBTITULO_DA_FILA} />
			{props.enviosParaVoce ? <CartaoDeEnviosParaVoce {...props.enviosParaVoce} /> : null}
			<div className="dwhub-indicadores dwhub-indicadores-retangulares">
				<Indicador
					rotulo="LEADS NA FILA"
					tom="info"
					icone={UsersRound}
					valor={String(props.naFila.valor)}
					detalhe={props.naFila.detalhe}
				/>
				<Indicador
					rotulo="CONTATO PENDENTE"
					tom="warn"
					icone={PhoneCall}
					valor={String(props.contatoPendente.valor)}
					detalhe={props.contatoPendente.detalhe}
				/>
				<Indicador
					rotulo="RECUPERADOS NO MÊS"
					tom="green"
					icone={UserRoundCheck}
					valor={String(props.recuperadosNoMes.valor)}
					detalhe={props.recuperadosNoMes.detalhe}
				/>
			</div>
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
						abas={abasDaFila(contagem)}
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
				total={{ total: props.total, daAba: contagem[props.abaAtiva], unidade: ['lead', 'leads'] }}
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
			{/* o follow-up mensal (task 71): os clientes que não seguiram, fora desta fila; a A02 não tem régua */}
			<Painel
				titulo="Fila de leads"
				subtitulo={props.subtituloDaFila}
				acao={{ rotulo: 'Follow-up mensal', href: '/dwhub/follow-ups' }}
			>
				<Tabela
					// alterações de 01/10: mais compacta que o 13 do pen
					respiro={10}
					vazio={props.vazio}
					colunas={[
						...(comCaixa ? [{ rotulo: '', largura: 40, selecao: true }] : []),
						// o nome com largura fixa e a triagem com a sobra: a triagem fica junto do nome (task 79)
						{ rotulo: 'LEAD', destaque: true, largura: 320 },
						{ rotulo: 'TRIAGEM' },
						{ rotulo: 'CORRETOR', largura: 190 },
						{ rotulo: 'ESPERA', largura: 90, alinhar: 'right' },
						{ rotulo: 'STATUS', largura: 170 },
						...(comAcoes ? [{ rotulo: 'AÇÕES', largura: 180, acoes: true }] : []),
					]}
					linhas={props.leads.map(lead => ({
						id: lead.id,
						href: lead.href ?? undefined,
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
							// a origem só aparece quando existe: sem ela, a linha fica como no pen
							lead.origem ? (
								<span key="nome" className="dwhub-lead-com-origem">
									<NomeDoLead lead={lead} />
									<span data-slot="origem-do-lead">
										<Selo tom="neutro">{lead.origem}</Selo>
									</span>
								</span>
							) : (
								<NomeDoLead key="nome" lead={lead} />
							),
							<CelulaDaTriagem key="triagem" lead={lead} acoes={props.triagem} />,
							lead.envioSelo || lead.envio ? (
								<span key="corretor" className="dwhub-celula-em-duas-linhas">
									<span>{lead.corretor}</span>
									<span data-slot="segunda-linha">
										{lead.envioSelo ? (
											<span data-slot="envio-aguardando" className="dwhub-envio-aguardando">
												<AlarmClock size={14} aria-hidden />
												<span>
													<strong>{lead.envioSelo.rotulo}</strong>
													<small>{lead.envioSelo.apoio}</small>
												</span>
											</span>
										) : (
											lead.envio
										)}
									</span>
								</span>
							) : (
								lead.corretor
							),
							lead.vencendoOPrazo ? (
								<span key="espera" className="dwhub-espera-vencida">
									<AlarmClock size={14} aria-hidden />
									{lead.espera}
								</span>
							) : (
								lead.espera
							),
							lead.vencendoOPrazo ? (
								<Selo key="estado" tom="danger">
									Vencendo o prazo
								</Selo>
							) : (
								<Selo key="estado" tom={ESTADO[lead.estado].tom}>
									{ESTADO[lead.estado].rotulo}
								</Selo>
							),
							...(comAcoes
								? [
										<span key="acoes" className="dwhub-tabela-acoes" data-empilhadas>
											{lead.acaoDeEnvio ? (
												// task 80: o Enviar é a ação principal da linha, o único botão cheio
												<LinkDeAcao
													forma="botao"
													destaque
													icone={Send}
													carregando={props.enviando === lead.id}
													aoClicar={() => props.aoEnviar?.(lead.id)}
												>
													{lead.acaoDeEnvio}
												</LinkDeAcao>
											) : null}
											{lead.acaoDeVinculo ? (
												<LinkDeAcao
													forma="botao"
													carregando={props.vinculando === lead.id}
													aoClicar={() => props.aoVincular?.(lead.id)}
												>
													Vincular
												</LinkDeAcao>
											) : null}
										</span>,
									]
								: []),
						],
					}))}
				/>
				{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
			</Painel>
			<AnimatePresence>{props.envio ? <DialogoDeEnvio {...props.envio} /> : null}</AnimatePresence>
			<AnimatePresence>{props.vinculo ? <DialogoDeVinculo {...props.vinculo} /> : null}</AnimatePresence>
		</TelaHub>
	)
}

/**
 * O nome com o link da A04; sem cliente (o lead da captura), o nome e o WhatsApp que a pessoa deixou
 * (task 62): é o contato de quem tria.
 */
function NomeDoLead({ lead }: { lead: LeadNaFilaDoGerente }) {
	if (lead.href)
		return (
			<Link className="dwhub-celula-link" href={lead.href}>
				{lead.nome}
			</Link>
		)
	return (
		<span className="dwhub-lead-com-origem">
			<span>{lead.nome}</span>
			{lead.whatsapp ? <BotaoWhatsApp telefone={lead.whatsapp} forma="link" de={lead.nome} /> : null}
		</span>
	)
}

/**
 * A triagem da linha (task 62): o selo do resultado (a descrição no `title`), com quem ela está, e as
 * ações. "Retomar" só com a delegação viva; "Delegar" só antes da triagem (task 81) — e troca de
 * correspondente pelo "Triar" de quem recebeu, ou retomando antes.
 */
function CelulaDaTriagem({ lead, acoes }: { lead: LeadNaFilaDoGerente; acoes?: AcoesDaTriagem }) {
	return (
		// em linha (alterações de 01/10): o selo e as ações lado a lado, sem aumentar a altura da linha
		<span className="dwhub-triagem" data-slot="triagem-do-lead" data-em-linha>
			{lead.triagem ? (
				<span title={lead.triagem.descricao ?? undefined}>
					<Selo tom={lead.triagem.tom}>{lead.triagem.rotulo}</Selo>
				</span>
			) : (
				// task 79: o que falta triar se destaca, em vez do texto apagado
				<span data-slot="sem-triagem">
					<Selo tom="info">Não triado</Selo>
				</span>
			)}
			{lead.delegadaA ? <span className="dwhub-triagem-vazia">com {lead.delegadaA}</span> : null}
			{acoes ? (
				<span className="dwhub-tabela-acoes" data-compactas>
					{lead.triagem?.encerrada ? null : (
						<LinkDeAcao forma="botao" aoClicar={() => acoes.aoTriar(lead.id)}>
							Triar
						</LinkDeAcao>
					)}
					{lead.delegadaA ? (
						<LinkDeAcao
							forma="botao"
							carregando={acoes.retomando === lead.id}
							aoClicar={() => acoes.aoRetomar(lead.id)}
						>
							Retomar
						</LinkDeAcao>
					) : lead.triagem ? null : (
						<LinkDeAcao forma="botao" aoClicar={() => acoes.aoDelegar(lead.id)}>
							Delegar
						</LinkDeAcao>
					)}
				</span>
			) : null}
		</span>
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
