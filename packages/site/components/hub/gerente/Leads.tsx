import {
	AlarmClock,
	Check,
	CheckSquare2,
	ClipboardCheck,
	Landmark,
	Megaphone,
	PhoneCall,
	Send,
	Square,
	UserRoundCheck,
	Users,
	UsersRound,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import Link from 'next/link'
import { useState } from 'react'
import type { EstadoNaFilaDoGerente } from '@/lib/hub/leadsDoGerente'
import { Abas } from '../Abas'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { DialogoDeEnvio, type DialogoDeEnvioProps } from './DialogoDeEnvio'
import { DialogoDeVinculo, type DialogoDeVinculoProps } from './DialogoDeVinculo'
import { NAVBAR_DO_GERENTE } from './navbar'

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
	 * O envio vivo como selo (task 76), "Aguardando Rafael · 4 min": no lugar do texto enquanto espera o
	 * aceite. Fora do pen, sem a régua de fidelidade. O recusado e o expirado seguem em `envio`.
	 */
	envioSelo?: { rotulo: string; tom: TomSelo } | null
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
	triagem?: { rotulo: string; tom: TomSelo; descricao: string | null } | null
	/** O correspondente com quem a triagem está; nulo quando está com o Gerente. */
	delegadaA?: string | null
}

/**
 * Os filtros da triagem e da atribuição (task 72), junto do de corretor. As opções já vêm com a de "todas"
 * no topo, de id vazio. Sem eles (a API de antes, que os ignoraria), o cabeçalho fica como era.
 */
export interface FiltrosDaFila {
	triagem: { rotulo: string; opcoes: readonly { id: string; rotulo: string }[] }
	atribuicao: { rotulo: string; opcoes: readonly { id: string; rotulo: string }[] }
	/** Recebem o id; vazio tira o filtro. */
	aoFiltrarTriagem?: (id: string) => void
	aoFiltrarAtribuicao?: (id: string) => void
	/** Task 76: a origem do lead e o resultado da análise de crédito; a API da 72 não os aplica. */
	origem?: { rotulo: string; opcoes: readonly { id: string; rotulo: string }[] }
	credito?: { rotulo: string; opcoes: readonly { id: string; rotulo: string }[] }
	aoFiltrarOrigem?: (id: string) => void
	aoFiltrarCredito?: (id: string) => void
}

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
	naFila: { valor: number; detalhe: string }
	contatoPendente: { valor: number; detalhe: string }
	recuperadosNoMes: { valor: number; detalhe: string }
	contagem: Record<AbaDosLeads, number>
	abaAtiva: AbaDosLeads
	/** As opções do seletor "Todos os corretores"; a primeira é a de todos, com id vazio. */
	corretores: readonly { id: string; rotulo: string }[]
	/** O rótulo do seletor: o corretor escolhido, ou "Todos os corretores". */
	corretorEscolhido: string
	busca: string
	/** "Vencendo o prazo de 2 dias primeiro, depois o mais antigo" */
	subtituloDaFila: string
	/** A frase da fila vazia, pelo recorte que a esvaziou. */
	vazio: string
	leads: LeadNaFilaDoGerente[]
	aoTrocarAba?: (aba: AbaDosLeads) => void
	/** Recebe o id do corretor; vazio é todos. */
	aoFiltrarCorretor?: (id: string) => void
	aoBuscar?: (texto: string) => void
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
}

/**
 * A02 · Leads para recuperar, do Gerente (lQNyh; task 53). A fila da imobiliária inteira: "Registrar
 * contato" e "Liberar" são do corretor na B02 (decisão 11); a triagem é do Gerente (task 62), na coluna
 * que era o "Motivo do bloqueio" — sem fonte desde que o Serasa saiu do fluxo (task 58). A linha abre o
 * cliente. Desde a task 63 o Gerente envia o lead a um corretor ("Enviar"/"Redistribuir", coluna AÇÕES,
 * fora do pen): a coluna só aparece quando alguma linha tem a ação, e sem ela a tabela fica como no pen.
 */
export function LeadsParaRecuperar(props: LeadsParaRecuperarProps) {
	const { contagem } = props
	const [leadsEscolhidos, setLeadsEscolhidos] = useState<Set<string>>(new Set())
	const [mostrarCheckboxes, setMostrarCheckboxes] = useState(false)
	const comAcoes = props.leads.some(lead => lead.acaoDeEnvio || lead.acaoDeVinculo)

	function aoToggleCheckbox(id: string) {
		setLeadsEscolhidos(atual => {
			const nova = new Set(atual)
			if (nova.has(id)) {
				nova.delete(id)
			} else {
				nova.add(id)
			}
			return nova
		})
	}

	function aoSelecionarTodos() {
		if (leadsEscolhidos.size === props.leads.length) {
			setLeadsEscolhidos(new Set())
		} else {
			setLeadsEscolhidos(new Set(props.leads.map(l => l.id)))
		}
	}
	return (
		<TelaHub navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais: props.iniciais }}>
			<Cabecalho
				titulo="Leads para recuperar"
				subtitulo="Quem foi bloqueado na simulação e ainda pode virar cliente"
			>
				{props.filtros ? (
					// task 72: fora do pen; a tela sem os filtros (a story da task 53) fica como era
					<div className="dwhub-filtros" data-slot="filtros-da-fila">
						<Seletor
							icone={ClipboardCheck}
							nome="Filtrar por triagem"
							rotulo={props.filtros.triagem.rotulo}
							opcoes={props.filtros.triagem.opcoes}
							aoEscolher={props.filtros.aoFiltrarTriagem}
						/>
						<Seletor
							icone={Send}
							nome="Filtrar por atribuição"
							rotulo={props.filtros.atribuicao.rotulo}
							opcoes={props.filtros.atribuicao.opcoes}
							aoEscolher={props.filtros.aoFiltrarAtribuicao}
						/>
						{props.filtros.origem ? (
							<Seletor
								icone={Megaphone}
								nome="Filtrar por origem"
								rotulo={props.filtros.origem.rotulo}
								opcoes={props.filtros.origem.opcoes}
								aoEscolher={props.filtros.aoFiltrarOrigem}
							/>
						) : null}
						{props.filtros.credito ? (
							<Seletor
								icone={Landmark}
								nome="Filtrar por crédito"
								rotulo={props.filtros.credito.rotulo}
								opcoes={props.filtros.credito.opcoes}
								aoEscolher={props.filtros.aoFiltrarCredito}
							/>
						) : null}
					</div>
				) : null}
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="LEADS NA FILA"
					icone={UsersRound}
					valor={String(props.naFila.valor)}
					detalhe={props.naFila.detalhe}
				/>
				<Indicador
					rotulo="CONTATO PENDENTE"
					icone={PhoneCall}
					valor={String(props.contatoPendente.valor)}
					detalhe={props.contatoPendente.detalhe}
				/>
				<Indicador
					rotulo="RECUPERADOS NO MÊS"
					icone={UserRoundCheck}
					valor={String(props.recuperadosNoMes.valor)}
					detalhe={props.recuperadosNoMes.detalhe}
				/>
			</div>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDosLeads)}
				abas={[
					{ id: 'TODOS', rotulo: 'Todos', contagem: contagem.TODOS },
					...ABAS.map(estado => ({
						id: estado,
						rotulo: ESTADO[estado].rotulo,
						contagem: contagem[estado],
					})),
				]}
			>
				<div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
					{leadsEscolhidos.size > 0 && (
						<>
							<button
								onClick={aoSelecionarTodos}
								style={{
									padding: '8px 12px',
									backgroundColor: '#f5f5f5',
									border: '1px solid #ddd',
									borderRadius: '4px',
									cursor: 'pointer',
									fontSize: '14px',
								}}
							>
								{leadsEscolhidos.size === props.leads.length ? 'Desselecionar' : 'Selecionar'} tudo ({leadsEscolhidos.size})
							</button>
							<button
								onClick={() => {
									/* TODO: Delegar leads */
								}}
								style={{
									padding: '8px 12px',
									backgroundColor: '#007bff',
									color: 'white',
									border: 'none',
									borderRadius: '4px',
									cursor: 'pointer',
									fontSize: '14px',
								}}
							>
								Delegar
							</button>
							<button
								onClick={() => {
									/* TODO: Enviar leads */
								}}
								style={{
									padding: '8px 12px',
									backgroundColor: '#28a745',
									color: 'white',
									border: 'none',
									borderRadius: '4px',
									cursor: 'pointer',
									fontSize: '14px',
								}}
							>
								Enviar
							</button>
						</>
					)}
					<button
						onClick={() => setMostrarCheckboxes(!mostrarCheckboxes)}
						style={{
							padding: '8px 12px',
							backgroundColor: mostrarCheckboxes ? '#e9ecef' : '#f5f5f5',
							border: '1px solid #ddd',
							borderRadius: '4px',
							cursor: 'pointer',
							fontSize: '14px',
						}}
					>
						{mostrarCheckboxes ? 'Desativar seleção' : 'Ativar seleção'}
					</button>
				</div>
				<Busca
					placeholder="Buscar por nome ou CPF"
					largura={300}
					valor={props.busca}
					aoMudar={props.aoBuscar}
				/>
			</Abas>
			{/* o follow-up mensal (task 71): os clientes que não seguiram, fora desta fila; a A02 não tem régua */}
			<Painel
				titulo="Fila de leads"
				subtitulo={props.subtituloDaFila}
				acao={{ rotulo: 'Follow-up mensal', href: '/dwhub/follow-ups' }}
			>
				<Tabela
					vazio={props.vazio}
					colunas={[
						...(mostrarCheckboxes ? [{ rotulo: '', largura: 40 }] : []),
						{ rotulo: 'LEAD', destaque: true },
												{ rotulo: 'TRIAGEM', largura: 230 },
						{ rotulo: 'CORRETOR', largura: 150 },
						{ rotulo: 'ESPERA', largura: 90, alinhar: 'right' },
						{ rotulo: 'STATUS', largura: 170 },
						...(comAcoes ? [{ rotulo: 'AÇÕES', largura: 130 }] : []),
					]}
					linhas={props.leads.map(lead => ({
						id: lead.id,
						href: lead.href ?? undefined,
						celulas: [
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
							...(mostrarCheckboxes
								? [
									<button
										key="checkbox"
										onClick={() => aoToggleCheckbox(lead.id)}
										style={{
											background: 'none',
											border: 'none',
											cursor: 'pointer',
											padding: 0,
											display: 'flex',
											alignItems: 'center',
										}}
									>
										{leadsEscolhidos.has(lead.id) ? (
											<CheckSquare2 size={18} />
										) : (
											<Square size={18} />
										)}
									</button>,
								]
								: []),
							<CelulaDaTriagem key="triagem" lead={lead} acoes={props.triagem} />,
							lead.envioSelo || lead.envio ? (
								<span key="corretor" className="dwhub-celula-em-duas-linhas">
									<span>{lead.corretor}</span>
									<span data-slot="segunda-linha">
										{lead.envioSelo ? (
											<Selo tom={lead.envioSelo.tom}>{lead.envioSelo.rotulo}</Selo>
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
										<span key="acoes" className="dwhub-tabela-acoes">
											{lead.acaoDeEnvio ? (
												<LinkDeAcao
													carregando={props.enviando === lead.id}
													aoClicar={() => props.aoEnviar?.(lead.id)}
												>
													{lead.acaoDeEnvio}
												</LinkDeAcao>
											) : null}
											{lead.acaoDeVinculo ? (
												<LinkDeAcao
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
			</Painel>
			<AnimatePresence>{props.envio ? <DialogoDeEnvio {...props.envio} /> : null}</AnimatePresence>
			<AnimatePresence>{props.vinculo ? <DialogoDeVinculo {...props.vinculo} /> : null}</AnimatePresence>
		</TelaHub>
	)
}

function SeletorDeCorretor(props: LeadsParaRecuperarProps) {
	return (
		<Seletor
			icone={Users}
			rotulo={props.corretorEscolhido}
			opcoes={props.corretores}
			aoEscolher={props.aoFiltrarCorretor}
		/>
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
			{lead.whatsapp ? <BotaoWhatsApp telefone={lead.whatsapp} forma="link" /> : null}
		</span>
	)
}

/**
 * A triagem da linha (task 62): o selo do resultado (a descrição no `title`), com quem ela está, e as
 * ações. "Retomar" só com a delegação viva; "Delegar" sem ela — e troca de correspondente pelo "Triar"
 * de quem recebeu, ou retomando antes.
 */
function CelulaDaTriagem({ lead, acoes }: { lead: LeadNaFilaDoGerente; acoes?: AcoesDaTriagem }) {
	return (
		<span className="dwhub-triagem" data-slot="triagem-do-lead">
			{lead.triagem ? (
				<span title={lead.triagem.descricao ?? undefined}>
					<Selo tom={lead.triagem.tom}>{lead.triagem.rotulo}</Selo>
				</span>
			) : (
				<span className="dwhub-triagem-vazia">Não triado</span>
			)}
			{lead.delegadaA ? <span className="dwhub-triagem-vazia">com {lead.delegadaA}</span> : null}
			{acoes ? (
				<span className="dwhub-tabela-acoes">
					<LinkDeAcao aoClicar={() => acoes.aoTriar(lead.id)}>Triar</LinkDeAcao>
					{lead.delegadaA ? (
						<LinkDeAcao carregando={acoes.retomando === lead.id} aoClicar={() => acoes.aoRetomar(lead.id)}>
							Retomar
						</LinkDeAcao>
					) : (
						<LinkDeAcao aoClicar={() => acoes.aoDelegar(lead.id)}>Delegar</LinkDeAcao>
					)}
				</span>
			) : null}
		</span>
	)
}
