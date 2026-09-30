import { Funnel, KeyRound, MessageSquareText, PhoneCall, ShieldCheck } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { pendente } from '@/lib/hub/pendencias'
import { Abas } from '../Abas'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { CartaoDoDialogo, FundoDoDialogo } from '../Dialogo'
import { LinkDeAcao } from '../LinkDeAcao'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

/** Os estados que a fila do corretor mostra — a A02 troca `SEM_POSSIBILIDADE` por `RECUPERADO`. */
export type EstadoDoLead =
	| 'NOVO'
	| 'CONTATO_PENDENTE'
	| 'CONTATO_REALIZADO'
	| 'EM_AVALIACAO'
	| 'RECUPERADO'
	| 'SEM_POSSIBILIDADE'

export type AbaDeLeads = 'TODOS' | EstadoDoLead

const ESTADO: Record<EstadoDoLead, { rotulo: string; tom: TomSelo }> = {
	NOVO: { rotulo: 'Novo', tom: 'info' },
	CONTATO_PENDENTE: { rotulo: 'Contato pendente', tom: 'danger' },
	CONTATO_REALIZADO: { rotulo: 'Contato realizado', tom: 'warn' },
	EM_AVALIACAO: { rotulo: 'Em avaliação', tom: 'warn' },
	RECUPERADO: { rotulo: 'Recuperado', tom: 'green' },
	SEM_POSSIBILIDADE: { rotulo: 'Sem possibilidade', tom: 'neutro' },
}

/**
 * O seletor "Todos os status" (task 20) é o mesmo recorte das abas, com o "Recuperado" que não tem
 * aba: escolher um status marca a aba dele, e clicar numa aba muda o rótulo do seletor.
 */
const STATUS = comTodos(
	'Todos os status',
	(Object.keys(ESTADO) as EstadoDoLead[]).map(id => ({ id, rotulo: ESTADO[id].rotulo })),
)

/** As abas da B02, na ordem do pen. */
const ABAS: EstadoDoLead[] = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'SEM_POSSIBILIDADE',
]

export interface LeadDoCorretor {
	id: string
	nome: string
	/** Já mascarado: "•••.318.•••-••" */
	cpf: string
	/** "Restrição no CPF"; travessão enquanto o domínio não guarda o motivo. */
	motivo: string
	/** "2 d" */
	espera: string
	estado: EstadoDoLead
	podeLiberar: boolean
	/** O rótulo de "Registrar"/"Reabrir", ou null quando o lead não tem próximo contato. */
	contato: string | null
	/** A análise de crédito do cadastro não respondeu: a linha oferece "Tentar de novo" (task 18). */
	creditoPendente?: boolean
	/** De onde veio, já com o rótulo ("Instagram"); o lead do app e o antigo não têm. */
	origem?: string | null
}

export interface LeadsDoCorretorProps {
	iniciais: string
	/** "7 pessoas bloqueadas na simulação que ainda podem virar cliente" */
	subtitulo: string
	contagem: Record<AbaDeLeads, number>
	abaAtiva: AbaDeLeads
	busca: string
	leads: LeadDoCorretor[]
	/** Aberto, vira a B03 por cima da lista. */
	liberacao?: LiberacaoProps
	aoTrocarAba?: (aba: AbaDeLeads) => void
	aoBuscar?: (texto: string) => void
	aoLiberar?: (id: string) => void
	aoRegistrarContato?: (id: string) => void
	/** O lead com o contato sendo registrado agora: o link dele gira. */
	registrandoContato?: string | null
	/** O "Tentar de novo" da consulta de crédito pendente (task 18). */
	aoTentarDeNovo?: (id: string) => void
	/** O lead com a consulta sendo repetida agora: o link dele gira. */
	tentandoDeNovo?: string | null
}

/** B02 · Corretor — meus leads (K18Emj). */
export function LeadsDoCorretor(props: LeadsDoCorretorProps) {
	const { contagem } = props
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'leads',
				iniciais: props.iniciais,
				acao: {
					rotulo: 'Registrar contato',
					icone: PhoneCall,
					aoClicar: pendente('registrar-contato-pela-navbar'),
				},
			}}
		>
			<Cabecalho titulo="Meus leads" subtitulo={props.subtitulo}>
				<Seletor
					icone={Funnel}
					nome="Filtrar por status"
					rotulo={rotuloDoFiltro(STATUS, props.abaAtiva, 'Todos os status')}
					opcoes={STATUS}
					aoEscolher={id => props.aoTrocarAba?.((id || 'TODOS') as AbaDeLeads)}
				/>
			</Cabecalho>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDeLeads)}
				abas={[
					{ id: 'TODOS', rotulo: 'Todos', contagem: contagem.TODOS },
					...ABAS.map(estado => ({
						id: estado,
						rotulo: ESTADO[estado].rotulo,
						contagem: contagem[estado],
					})),
				]}
			>
				<Busca placeholder="Buscar lead" largura={300} valor={props.busca} aoMudar={props.aoBuscar} />
			</Abas>
			<Painel
				titulo="Fila de leads"
				subtitulo="Sua carteira · liberar a continuação não precisa de aprovação"
			>
				<Tabela
					respiro={12}
					vazio={
						props.busca
							? 'Nenhum lead com esse nome ou CPF.'
							: props.abaAtiva === 'TODOS'
								? 'Nenhum lead na sua fila.'
								: `Nenhum lead em "${ESTADO[props.abaAtiva].rotulo}".`
					}
					colunas={[
						{ rotulo: 'LEAD', destaque: true },
						{ rotulo: 'CPF', largura: 140 },
						{ rotulo: 'MOTIVO DO BLOQUEIO', largura: 220 },
						{ rotulo: 'ESPERA', largura: 90, alinhar: 'right' },
						{ rotulo: 'STATUS', largura: 170 },
						{ rotulo: 'AÇÕES', largura: 190 },
					]}
					linhas={props.leads.map(lead => ({
						id: lead.id,
						celulas: [
							// a origem só aparece quando existe: sem ela, a linha fica como no pen (ZcQjY)
							lead.origem ? (
								<span key="lead" className="dwhub-lead-com-origem">
									{lead.nome}
									<span data-slot="origem-do-lead">
										<Selo tom="neutro">{lead.origem}</Selo>
									</span>
								</span>
							) : (
								lead.nome
							),
							lead.cpf,
							lead.motivo,
							lead.espera,
							<Selo key="estado" tom={ESTADO[lead.estado].tom}>
								{ESTADO[lead.estado].rotulo}
							</Selo>,
							<span key="acoes" className="dwhub-tabela-acoes">
								{lead.contato ? (
									<LinkDeAcao
										carregando={props.registrandoContato === lead.id}
										aoClicar={() => props.aoRegistrarContato?.(lead.id)}
									>
										{lead.contato}
									</LinkDeAcao>
								) : null}
								{lead.creditoPendente ? (
									<LinkDeAcao
										carregando={props.tentandoDeNovo === lead.id}
										aoClicar={() => props.aoTentarDeNovo?.(lead.id)}
									>
										Tentar de novo
									</LinkDeAcao>
								) : null}
								{lead.podeLiberar ? (
									<button
										type="button"
										className="dwhub-link"
										data-slot="link"
										onClick={() => props.aoLiberar?.(lead.id)}
									>
										Liberar
									</button>
								) : null}
							</span>,
						],
					}))}
				/>
			</Painel>
			<AnimatePresence>{props.liberacao ? <Liberacao {...props.liberacao} /> : null}</AnimatePresence>
		</TelaHub>
	)
}

export interface LiberacaoProps {
	/** "Ana Paula Moreira · CPF •••.318.•••-••" */
	lead: string
	/** "O lead foi bloqueado na simulação por restrição no CPF. …" */
	explicacao: string
	motivo: string
	/** "Registro imutável · 3 de setembro, 09:48 · Marina Souza" */
	registro: string
	/** O que o "Novo lead" guardou (decisão de 30/09), para quem libera saber de onde a pessoa veio. */
	origem?: string | null
	observacao?: string | null
	liberando?: boolean
	erro?: string
	aoEscrever?: (motivo: string) => void
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * B03 · Liberar continuação (ZcQjY), o diálogo sobre a B02. O motivo é obrigatório porque é ele
 * que vai para a auditoria: sem texto, o botão não habilita.
 */
export function Liberacao(props: LiberacaoProps) {
	const faltaMotivo = !props.motivo.trim()
	return (
		<FundoDoDialogo topo="195">
			<CartaoDoDialogo
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby="dwhub-dialogo-titulo"
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom="warn">
						<KeyRound size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id="dwhub-dialogo-titulo">Liberar continuação</h2>
						<p>{props.lead}</p>
					</div>
				</header>
				{/*
				 * a observação do "Novo lead" pode ter 500 caracteres: com ela o corpo rola para o rodapé
				 * caber. Sem dado do cadastro fica como no pen (ZcQjY): o overflow troca o antialiasing.
				 */}
				<div
					className="dwhub-dialogo-corpo"
					data-respiro="18"
					data-rolavel={props.origem || props.observacao ? true : undefined}
				>
					<p className="dwhub-dialogo-explicacao">{props.explicacao}</p>
					{props.origem || props.observacao ? (
						<p className="dwhub-dialogo-explicacao" data-slot="dados-do-cadastro">
							{[
								props.origem ? `Origem: ${props.origem}` : null,
								props.observacao ? `Observação: ${props.observacao}` : null,
							]
								.filter(Boolean)
								.join(' · ')}
						</p>
					) : null}
					<AreaDeTexto
						rotulo="Motivo da liberação (obrigatório)"
						icone={MessageSquareText}
						altura={88}
						ajuda={props.erro ?? 'Registrado na auditoria · visível ao Gerente.'}
						value={props.motivo}
						onChange={e => props.aoEscrever?.(e.target.value)}
					/>
					<Nota icone={ShieldCheck}>{props.registro}</Nota>
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" aoClicar={props.aoCancelar}>
						Cancelar
					</Botao>
					<Botao
						variante="primario"
						icone={KeyRound}
						desabilitado={faltaMotivo || props.liberando}
						aoClicar={props.aoConfirmar}
					>
						{props.liberando ? 'Liberando…' : 'Liberar continuação'}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
