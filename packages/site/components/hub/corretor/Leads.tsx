'use client'

import { Funnel, KeyRound, MessageSquareText, ShieldCheck } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import Link from 'next/link'
import { useRef } from 'react'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { Abas } from '../Abas'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { BotaoDeOrdem, type BotaoDeOrdemProps } from '../BotaoDeOrdem'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'
import { DialogoDeVinculo, type DialogoDeVinculoProps } from '../gerente/DialogoDeVinculo'
import { LinkDeAcao } from '../LinkDeAcao'
import { Nota } from '../Nota'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { DialogoDeEncerrarLead, type DialogoDeEncerrarLeadProps } from './DialogoDeEncerrarLead'

/** Os estados que a fila do corretor mostra — a A02 troca `SEM_POSSIBILIDADE` por `RECUPERADO`. */
export type EstadoDoLead =
	| 'NOVO'
	| 'CONTATO_PENDENTE'
	| 'CONTATO_REALIZADO'
	| 'EM_AVALIACAO'
	| 'RECUPERADO'
	| 'SEM_POSSIBILIDADE'

export type AbaDeLeads = 'TODOS' | EstadoDoLead

export const ESTADO: Record<EstadoDoLead, { rotulo: string; tom: TomSelo }> = {
	NOVO: { rotulo: 'Novo', tom: 'info' },
	CONTATO_PENDENTE: { rotulo: 'Contato pendente', tom: 'warn' },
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
	/** Pode sair da fila como Sem possibilidade (task 101); a API de antes não manda, e ausente conta como não. */
	podeEncerrar?: boolean
	/** O rótulo do próximo passo ("Marcar contato realizado"…) ou "Reabrir", ou null quando o lead não tem próximo contato. */
	contato: string | null
	/** De onde veio, já com o rótulo ("Instagram"); o lead do app e o antigo não têm. */
	origem?: string | null
	/**
	 * A tela do cliente, para onde o nome leva (re-review da #183): o lead em atendimento sem jornada não
	 * tem outra ação na linha. O lead da captura sem cliente fica sem link.
	 */
	href?: string | null
	/** O WhatsApp do lead da captura (task 63), já formatado: sem cliente, é o contato que ele tem. */
	whatsapp?: string | null
	/** O lead sem CPF que o corretor pode completar (pedido de 04/11). */
	podeInformarCpf?: boolean
}

/** Um envio do Gerente esperando o aceite do corretor (task 63). */
export interface EnviadoAoCorretor {
	id: string
	nome: string
	/** Já com o rótulo ("Instagram"). */
	origem?: string | null
	/** "Enviado por Marina Souza" */
	enviadoPor: string
	/** "expira em 4 min" */
	prazo: string
}

export interface LeadsDoCorretorProps {
	iniciais: string
	/** O "Novo lead" da navbar, como na visão geral (06/11: no celular, a gerente cadastrava pelo "Novo cliente"). */
	aoNovoLead?: () => void
	/** "7 pessoas bloqueadas na simulação que ainda podem virar cliente" */
	subtitulo: string
	contagem: Record<AbaDeLeads, number>
	abaAtiva: AbaDeLeads
	busca: string
	leads: LeadDoCorretor[]
	/** Aberto, vira a B03 por cima da lista. */
	liberacao?: LiberacaoProps
	/** Aberto, vira a B03.1 por cima da lista (task 101). */
	encerramento?: DialogoDeEncerrarLeadProps
	aoTrocarAba?: (aba: AbaDeLeads) => void
	aoBuscar?: (texto: string) => void
	aoLiberar?: (id: string) => void
	aoEncerrar?: (id: string) => void
	/** Aberto, o "Informar CPF" (o vínculo ao cliente, 04/11) por cima da lista. */
	vinculo?: DialogoDeVinculoProps
	aoInformarCpf?: (id: string) => void
	aoRegistrarContato?: (id: string) => void
	/** O lead com o contato sendo registrado agora: o link dele gira. */
	registrandoContato?: string | null
	/** Os envios do Gerente no prazo (task 63); sem nenhum, o painel não aparece e a tela fica como no pen. */
	enviados?: EnviadoAoCorretor[]
	aoAceitar?: (envioId: string) => void
	aoRecusar?: (envioId: string) => void
	/** O envio sendo respondido agora: os links dele giram. */
	respondendo?: string | null
	paginacao?: PaginacaoProps
	/**
	 * O botão "Mais recentes / Mais antigos" (pedido de 17/11), ao lado do filtro de status. Só com a API que ordena:
	 * a de antes ignoraria o parâmetro.
	 */
	ordem?: BotaoDeOrdemProps
}

/** B02 · Corretor — meus leads (K18Emj). */
export function LeadsDoCorretor(props: LeadsDoCorretorProps) {
	const { contagem } = props
	/** A fila recebe o foco quando o diálogo fecha sem o botão que o abriu (o lead encerrado perde o "Encerrar"). */
	const fila = useRef<HTMLDivElement>(null)
	const focoDeRetorno = () => fila.current
	const seletorDeStatus = (
		<Seletor
			icone={Funnel}
			nome="Filtrar por status"
			rotulo={rotuloDoFiltro(STATUS, props.abaAtiva, 'Todos os status')}
			opcoes={STATUS}
			aoEscolher={id => props.aoTrocarAba?.((id || 'TODOS') as AbaDeLeads)}
		/>
	)
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'leads',
				iniciais: props.iniciais,
				...(props.aoNovoLead ? { acao: acaoNovoLead(props.aoNovoLead) } : {}),
			}}
		>
			<Cabecalho titulo="Meus leads" subtitulo={props.subtitulo}>
				{/* sem a ordem, o seletor sozinho, como no pen (K18Emj); com ela, os dois lado a lado e, no celular, à
				    esquerda como o seletor sozinho ficava */}
				{props.ordem ? (
					<div className="dwhub-filtros" data-slot="filtros-da-fila">
						{seletorDeStatus}
						<BotaoDeOrdem {...props.ordem} />
					</div>
				) : (
					seletorDeStatus
				)}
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
			{props.enviados?.length ? (
				<Painel
					titulo="Enviados pelo Gerente"
					subtitulo="Aceite em até 5 minutos; sem resposta, o lead volta para o Gerente"
				>
					<Tabela
						respiro={12}
						vazio=""
						colunas={[
							{ rotulo: 'LEAD', destaque: true },
							{ rotulo: 'ENVIADO POR', largura: 220 },
							{ rotulo: 'PRAZO', largura: 150 },
							{ rotulo: 'AÇÕES', largura: 190, acoes: true },
						]}
						linhas={props.enviados.map(enviado => ({
							id: enviado.id,
							celulas: [
								enviado.origem ? (
									<span key="lead" className="dwhub-lead-com-origem">
										{enviado.nome}
										<span data-slot="origem-do-lead">
											<Selo tom="neutro">{enviado.origem}</Selo>
										</span>
									</span>
								) : (
									enviado.nome
								),
								enviado.enviadoPor,
								<Selo key="prazo" tom="warn">
									{enviado.prazo}
								</Selo>,
								<span key="acoes" className="dwhub-tabela-acoes">
									<LinkDeAcao
										carregando={props.respondendo === enviado.id}
										aoClicar={() => props.aoAceitar?.(enviado.id)}
									>
										Aceitar
									</LinkDeAcao>
									<LinkDeAcao
										carregando={props.respondendo === enviado.id}
										aoClicar={() => props.aoRecusar?.(enviado.id)}
									>
										Recusar
									</LinkDeAcao>
								</span>,
							],
						}))}
					/>
				</Painel>
			) : null}
			<Painel
				titulo="Fila de leads"
				subtitulo="Sua carteira · liberar a continuação não precisa de aprovação"
				acao={{ rotulo: 'Follow-up mensal', href: '/dwhub/follow-ups' }}
			>
				<div ref={fila} className="dwhub-fila-de-leads" tabIndex={-1}>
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
							// 230 (era 190): cabe o "Encerrar" depois do "Liberar" (task 101)
							{ rotulo: 'AÇÕES', largura: 230, acoes: true },
						]}
						linhas={props.leads.map(lead => {
							const titulo = lead.href ? (
								<Link key="nome" className="dwhub-celula-link" href={lead.href}>
									{lead.nome}
								</Link>
							) : (
								<span key="nome">{lead.nome}</span>
							)
							// O WhatsApp abaixo do nome, como link para a conversa (task 92): no lead da captura (task 63),
							// sem cliente para abrir, é o caminho até a pessoa; nos outros, o contato rápido.
							const nome = lead.whatsapp ? (
								<span key="nome" className="dwhub-celula-em-duas-linhas">
									{titulo}
									<span data-slot="segunda-linha">
										<BotaoWhatsApp
											forma="link"
											telefone={lead.whatsapp}
											rotulo={`WhatsApp ${lead.whatsapp}`}
											de={lead.nome}
										/>
									</span>
								</span>
							) : (
								titulo
							)
							return {
								id: lead.id,
								celulas: [
									// a origem só aparece quando existe: sem ela, a linha fica como no pen (ZcQjY)
									lead.origem ? (
										<span key="lead" className="dwhub-lead-com-origem">
											{nome}
											<span data-slot="origem-do-lead">
												<Selo tom="neutro">{lead.origem}</Selo>
											</span>
										</span>
									) : (
										nome
									),
									// no lead sem cliente o CPF é o que falta: a ação mora aqui, não na coluna de ações, que tem 230 px
									lead.podeInformarCpf ? (
										<LinkDeAcao key="cpf" aoClicar={() => props.aoInformarCpf?.(lead.id)}>
											Informar CPF
										</LinkDeAcao>
									) : (
										lead.cpf
									),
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
										{lead.podeEncerrar ? (
											<LinkDeAcao tom="danger" aoClicar={() => props.aoEncerrar?.(lead.id)}>
												Encerrar
											</LinkDeAcao>
										) : null}
									</span>,
								],
							}
						})}
					/>
				</div>
				{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
			</Painel>
			<AnimatePresence>
				{props.liberacao ? <Liberacao {...props.liberacao} focoDeRetorno={focoDeRetorno} /> : null}
			</AnimatePresence>
			<AnimatePresence>
				{props.encerramento ? (
					<DialogoDeEncerrarLead {...props.encerramento} focoDeRetorno={focoDeRetorno} />
				) : null}
			</AnimatePresence>
			<AnimatePresence>
				{props.vinculo ? (
					<DialogoDeVinculo {...props.vinculo} doCorretor focoDeRetorno={focoDeRetorno} />
				) : null}
			</AnimatePresence>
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
	/** Onde o foco cai ao fechar se o "Liberar" que abriu saiu da página (`useFocoDoDialogo`). */
	focoDeRetorno?: () => HTMLElement | null
}

/**
 * B03 · Liberar continuação (ZcQjY), o diálogo sobre a B02. O motivo é obrigatório porque é ele
 * que vai para a auditoria: sem texto, o botão não habilita.
 */
export function Liberacao(props: LiberacaoProps) {
	const faltaMotivo = !props.motivo.trim()
	const cartao = useRef<HTMLDivElement>(null)
	const ids = useIdsDoDialogo()
	// task 46: Esc é o "Cancelar", menos com a liberação em andamento
	useFocoDoDialogo(cartao, {
		aoCancelar: props.aoCancelar,
		bloqueado: props.liberando,
		focoDeRetorno: props.focoDeRetorno,
	})
	return (
		<FundoDoDialogo topo="195">
			<CartaoDoDialogo
				ref={cartao}
				className="dwhub-dialogo"
				role="dialog"
				aria-modal="true"
				aria-labelledby={ids.titulo}
				aria-describedby={ids.subtitulo}
				aria-busy={props.liberando || undefined}
				tabIndex={-1}
			>
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone" data-tom="warn">
						<KeyRound size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id={ids.titulo}>Liberar continuação</h2>
						<p id={ids.subtitulo}>{props.lead}</p>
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
						// enviando, o motivo que foi para a API não muda na tela (o diálogo está bloqueado)
						readOnly={props.liberando}
						onChange={e => props.aoEscrever?.(e.target.value)}
					/>
					<Nota icone={ShieldCheck}>{props.registro}</Nota>
				</div>
				<footer className="dwhub-dialogo-rodape">
					{/* enviando (task 101, padrão da PR A): o diálogo fica bloqueado e o primário gira sem `disabled` */}
					<Botao variante="secundario" desabilitado={props.liberando} aoClicar={props.aoCancelar}>
						Cancelar
					</Botao>
					<Botao
						variante="primario"
						icone={KeyRound}
						// enviando, só gira: o `disabled` nativo tirava o foco do botão, mesmo com o motivo apagado
						desabilitado={faltaMotivo && !props.liberando}
						carregando={props.liberando}
						aoClicar={props.aoConfirmar}
					>
						{props.liberando ? 'Liberando…' : 'Liberar continuação'}
					</Botao>
				</footer>
			</CartaoDoDialogo>
		</FundoDoDialogo>
	)
}
