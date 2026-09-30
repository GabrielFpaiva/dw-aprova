import { AlarmClock, PhoneCall, UserRoundCheck, Users, UsersRound } from 'lucide-react'
import Link from 'next/link'
import type { EstadoNaFilaDoGerente } from '@/lib/hub/leadsDoGerente'
import { Abas } from '../Abas'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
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
	/** "Restrição no CPF"; travessão enquanto o domínio não guarda o motivo. */
	motivo: string
	/** O corretor dono da carteira; travessão sem corretor. */
	corretor: string
	/** "2 d" */
	espera: string
	estado: EstadoNaFilaDoGerente
	/** Em contato pendente além do prazo da G05: vem no topo e com destaque. */
	vencendoOPrazo: boolean
	/** De onde veio, já com o rótulo ("Instagram"); o lead do app e o antigo não têm. */
	origem?: string | null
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
}

/**
 * A02 · Leads para recuperar, do Gerente (lQNyh; task 53). A fila da imobiliária inteira, só leitura: sem
 * "Registrar contato" nem "Liberar", que são do corretor na B02 (decisão 11). A linha abre o cliente.
 */
export function LeadsParaRecuperar(props: LeadsParaRecuperarProps) {
	const { contagem } = props
	return (
		<TelaHub navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais: props.iniciais }}>
			<Cabecalho
				titulo="Leads para recuperar"
				subtitulo="Quem foi bloqueado na simulação e ainda pode virar cliente"
			>
				<Seletor
					icone={Users}
					rotulo={props.corretorEscolhido}
					opcoes={props.corretores}
					aoEscolher={props.aoFiltrarCorretor}
				/>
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
				<Busca
					placeholder="Buscar por nome ou CPF"
					largura={300}
					valor={props.busca}
					aoMudar={props.aoBuscar}
				/>
			</Abas>
			<Painel titulo="Fila de leads" subtitulo={props.subtituloDaFila}>
				<Tabela
					vazio={props.vazio}
					colunas={[
						{ rotulo: 'LEAD', destaque: true },
						{ rotulo: 'CPF', largura: 150 },
						{ rotulo: 'MOTIVO DO BLOQUEIO', largura: 230 },
						{ rotulo: 'CORRETOR', largura: 150 },
						{ rotulo: 'ESPERA', largura: 90, alinhar: 'right' },
						{ rotulo: 'STATUS', largura: 170 },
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
							lead.cpf,
							lead.motivo,
							lead.corretor,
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
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}

/** O nome com o link da A04; sem cliente (o lead da captura), só o nome. */
function NomeDoLead({ lead }: { lead: LeadNaFilaDoGerente }) {
	return lead.href ? (
		<Link className="dwhub-celula-link" href={lead.href}>
			{lead.nome}
		</Link>
	) : (
		<span>{lead.nome}</span>
	)
}
