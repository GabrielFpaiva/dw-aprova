'use client'

import { KeyRound, MessageSquareText, ShieldCheck } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { type AcaoDoCorretor, acoesDoLeadDoCorretor } from '@/lib/hub/acaoDaLinha'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { useAssentado } from '@/lib/hub/useAssentado'
import { Abas } from '../Abas'
import { AreaDeTexto } from '../AreaDeTexto'
import { BarraDeFiltros } from '../BarraDeFiltros'
import { Botao } from '../Botao'
import type { BotaoDeOrdemProps } from '../BotaoDeOrdem'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { CartaoDoDialogo, FundoDoDialogo, useFocoDoDialogo, useIdsDoDialogo } from '../Dialogo'
import { DialogoDeVinculo, type DialogoDeVinculoProps } from '../gerente/DialogoDeVinculo'
import { devolverOFocoARegiao, partesDaSegundaLinha } from '../gerente/Leads'
import { LinkDeAcao } from '../LinkDeAcao'
import { type ItemDoMenu, MenuDaLinha } from '../MenuDaLinha'
import { Nota } from '../Nota'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { DialogoDeEncerrarLead, type DialogoDeEncerrarLeadProps } from './DialogoDeEncerrarLead'
import { FolhaDoEnvio, type FolhaDoEnvioProps } from './FolhaDoEnvio'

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
 * Aceitar e Recusar de um envio do painel. A resposta (ou o prazo) do envio de cima sobe os de baixo, com os botões no
 * mesmo ponto: a linha que mudou de lugar espera um instante para responder; as outras seguem respondendo.
 */
function RespostasDoEnvio(props: {
	linha: number
	respondendo: boolean
	aoAceitar: () => void
	aoRecusar: () => void
}) {
	const inerte = !useAssentado(props.linha)
	return (
		<span className="dwhub-tabela-acoes">
			<LinkDeAcao carregando={props.respondendo} inerte={inerte} aoClicar={props.aoAceitar}>
				Aceitar
			</LinkDeAcao>
			<LinkDeAcao carregando={props.respondendo} inerte={inerte} aoClicar={props.aoRecusar}>
				Recusar
			</LinkDeAcao>
		</span>
	)
}

/** O título da página, e o nome da região da lista (125-D3, C-22): os e2e e o leitor de tela a acham por ele. */
const TITULO = 'Meus leads'

/**
 * As abas da B02, na ordem do pen: cada status do lead tem a sua, o "Recuperado" entre "Em avaliação" e "Sem
 * possibilidade" (125-A, D-6). O seletor "Todos os status" (task 20) saiu: ele só dava o que faltava de aba.
 */
const ABAS: EstadoDoLead[] = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'RECUPERADO',
	'SEM_POSSIBILIDADE',
]

export interface LeadDoCorretor {
	id: string
	nome: string
	/** Já mascarado: "•••.318.•••-••" */
	cpf: string
	/** "Restrição no CPF". Vazio, ou o travessão que a API de antes manda enquanto o domínio não guarda o motivo, é "sem motivo": a célula fica vazia. */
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
	/** A `trocar` da barra: sem dimensões, o "Limpar tudo" só manda `busca: null` (a URL perde a busca na hora). */
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	/** O `pagina.total` da leitura, para o "N de M" (M é a contagem da aba ativa); indefinido enquanto a lista relê. */
	total?: number
	aoLiberar?: (id: string) => void
	aoEncerrar?: (id: string) => void
	/** Aberto, o "Informar CPF" (o vínculo ao cliente, 04/11) por cima da lista. */
	vinculo?: DialogoDeVinculoProps
	/**
	 * O lead do diálogo aberto (a liberação, o encerramento ou o "Informar CPF"): ao fechar, o foco volta ao ⋯ da
	 * linha dele se ela ainda o tem, e senão à região da lista (`focoDeRetornoDoLead`). Sem ele, à região.
	 */
	leadDoDialogo?: string | null
	aoInformarCpf?: (id: string) => void
	aoRegistrarContato?: (id: string) => void
	/** O lead com o contato sendo registrado agora: o link dele gira. */
	registrandoContato?: string | null
	/** Aberta, a folha "Lead novo para você" (task 130.7), só no celular; o `id` é o do envio. */
	folha?: FolhaDoEnvioProps & { id: string }
	/** Os envios do Gerente no prazo (task 63); sem nenhum, o painel não aparece e a tela fica como no pen. */
	enviados?: EnviadoAoCorretor[]
	aoAceitar?: (envioId: string) => void
	aoRecusar?: (envioId: string) => void
	/** O envio sendo respondido agora: os links dele giram. */
	respondendo?: string | null
	paginacao?: PaginacaoProps
	/**
	 * O botão "Mais recentes / Mais antigos" (pedido de 17/11), no fim da barra de filtros. Só com a API que ordena:
	 * a de antes ignoraria o parâmetro.
	 */
	ordem?: BotaoDeOrdemProps
}

/** O que cada ação da linha chama: as mesmas da tela (`LeadsDoCorretorProps`), com o id do lead. */
export interface AcoesDaLinha {
	aoRegistrarContato?: (id: string) => void
	aoLiberar?: (id: string) => void
	aoInformarCpf?: (id: string) => void
	aoEncerrar?: (id: string) => void
}

/** A principal e o menu ⋯ do lead pela L-3 (`acoesDoLeadDoCorretor`): ausente `podeEncerrar` ou `podeInformarCpf` conta como não. */
function acoesDoLead(lead: LeadDoCorretor) {
	return acoesDoLeadDoCorretor({
		estado: lead.estado,
		contato: lead.contato,
		podeLiberar: lead.podeLiberar,
		podeEncerrar: lead.podeEncerrar ?? false,
		podeInformarCpf: lead.podeInformarCpf ?? false,
	})
}

function itemDoMenu(acao: AcaoDoCorretor, lead: LeadDoCorretor, acoes: AcoesDaLinha): ItemDoMenu {
	switch (acao.tipo) {
		case 'CONTATO':
			return { id: 'contato', rotulo: acao.rotulo, aoEscolher: () => acoes.aoRegistrarContato?.(lead.id) }
		case 'LIBERAR':
			return { id: 'liberar', rotulo: 'Liberar', aoEscolher: () => acoes.aoLiberar?.(lead.id) }
		case 'INFORMAR_CPF':
			return { id: 'informar-cpf', rotulo: 'Informar CPF', aoEscolher: () => acoes.aoInformarCpf?.(lead.id) }
		case 'ENCERRAR':
			return {
				id: 'encerrar',
				rotulo: 'Encerrar',
				perigo: true,
				aoEscolher: () => acoes.aoEncerrar?.(lead.id),
			}
	}
}

/** Os itens do menu ⋯ da linha, na ordem da L-3: contato, liberar, informar o CPF e, por último, o Encerrar em vermelho. */
export function itensDoMenuDoLead(lead: LeadDoCorretor, acoes: AcoesDaLinha): ItemDoMenu[] {
	return acoesDoLead(lead).menu.map(acao => itemDoMenu(acao, lead, acoes))
}

/**
 * Onde o foco cai quando o diálogo de um lead fecha e quem o abriu saiu da página: o ⋯ da linha dele, se ela
 * continua com um (o lead encerrado ainda tem o "Reabrir" no menu), e senão a região da lista (`tabIndex={-1}`),
 * como o `focoDeRetorno` do diálogo manda (#280, C-14). A linha se acha pelo `data-lead` do nome dela: a célula de
 * ação não tem caixa própria para levá-lo (o botão e o ⋯ são filhos diretos da célula, como na A02).
 */
export function focoDeRetornoDoLead(
	regiao: HTMLElement | null,
	leadId: string | null | undefined,
): HTMLElement | null {
	if (!regiao) return null
	const nome = leadId
		? Array.from(regiao.querySelectorAll('[data-lead]')).find(el => el.getAttribute('data-lead') === leadId)
		: null
	return nome?.closest('tr')?.querySelector<HTMLElement>('[data-slot="menu-da-linha"]') ?? regiao
}

/**
 * A célula de ação da linha (L-3): um botão cheio com a ação principal e, se sobrou ação, o ⋯ com o resto. O
 * "Encerrar" nunca é o botão: fica só no menu, em vermelho. Sem principal e sem menu, devolve `null` e a célula é
 * vazia (`td:empty`): no cartão do celular ela some, sem a faixa de uma caixa vazia (125-BC-fix4, a mesma regra da
 * A02). O botão e o ⋯ são filhos diretos da célula, como na A02: o CSS do cartão os põe lado a lado, com o ⋯ à
 * direita. O `focoDeRetorno` é a região da lista: o menu o usa quando a linha sai da leitura com o foco no ⋯ ou no
 * menu aberto (spec :428); obrigatório, para a omissão não passar no `tsc`.
 */
export function AcoesDaLinhaDoLead({
	lead,
	acoes,
	registrando,
	focoDeRetorno,
}: {
	lead: LeadDoCorretor
	acoes: AcoesDaLinha
	registrando: boolean
	focoDeRetorno: () => HTMLElement | null
}) {
	const { principal, menu } = acoesDoLead(lead)
	if (!principal && menu.length === 0) return null
	const itens = itensDoMenuDoLead(lead, acoes)
	return (
		<>
			{principal?.tipo === 'CONTATO' ? (
				<LinkDeAcao
					forma="botao"
					destaque
					carregando={registrando}
					aoClicar={() => acoes.aoRegistrarContato?.(lead.id)}
				>
					{principal.rotulo}
				</LinkDeAcao>
			) : null}
			{principal?.tipo === 'LIBERAR' ? (
				<LinkDeAcao forma="botao" destaque aoClicar={() => acoes.aoLiberar?.(lead.id)}>
					Liberar
				</LinkDeAcao>
			) : null}
			{menu.length > 0 ? <MenuDaLinha nome={lead.nome} itens={itens} focoDeRetorno={focoDeRetorno} /> : null}
		</>
	)
}

/** B02 · Corretor — meus leads (K18Emj). */
export function LeadsDoCorretor(props: LeadsDoCorretorProps) {
	const { contagem } = props
	/**
	 * A fila recebe o foco quando o diálogo fecha sem o botão que o abriu (o lead encerrado perde o "Encerrar"), a
	 * não ser que a linha dele ainda tenha o ⋯: aí é o ⋯.
	 */
	const fila = useRef<HTMLDivElement>(null)
	const focoDeRetorno = () => focoDeRetornoDoLead(fila.current, props.leadDoDialogo)
	/** O ⋯ que sai da página (a linha deixou a leitura) leva o foco à própria região, e não a outro ⋯. */
	const regiaoDaLista = () => fila.current
	/**
	 * O foco que a linha perdeu sem diálogo nem menu (125-BC-fix3, o mesmo vigia da A02, C-14, #280): a ação principal
	 * troca o botão que o tinha (o "Marcar contato realizado" vira "Liberar", outro elemento) ou a releitura tira a
	 * linha da aba filtrada, e o navegador deixa o foco no `body`. A região da lista o recebe, sem rolar a página.
	 */
	const ultimoFoco = useRef<HTMLElement | null>(null)
	useEffect(() => {
		// o que tem o foco dentro da região; a própria região, ou o que está fora dela, não é "o que a linha perdeu"
		const aoFocar = (evento: FocusEvent) => {
			const alvo = evento.target instanceof HTMLElement ? evento.target : null
			ultimoFoco.current = alvo && alvo !== fila.current && fila.current?.contains(alvo) ? alvo : null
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
				regiao: fila.current,
			})
		) {
			ultimoFoco.current = null
		} else if (ultimo?.isConnected && document.activeElement !== ultimo) {
			// o foco foi para outro lugar com o elemento ainda na página: ele já não é o que a linha perdeu
			ultimoFoco.current = null
		}
	})
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'leads',
				iniciais: props.iniciais,
				...(props.aoNovoLead ? { acao: acaoNovoLead(props.aoNovoLead) } : {}),
			}}
		>
			<Cabecalho titulo={TITULO} subtitulo={props.subtitulo}>
				<Link className="dwhub-cabecalho-atalho" href="/dwhub/follow-ups">
					Follow-up mensal
				</Link>
			</Cabecalho>
			{/*
			  A barra de filtros (125-A, C-2) sem dimensões: o recorte da B02 são as abas, a busca e a ordem, e não há
			  "Filtrar" (K18Emj).
			*/}
			<BarraDeFiltros
				abas={
					<Abas
						// sete abas: passam de 1024 px, e a lista rola por dentro em vez de rolar a página
						rolaSempre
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
					/>
				}
				dimensoes={[]}
				aoTrocar={props.aoTrocarFiltros ?? (() => {})}
				busca={{ placeholder: 'Buscar lead', valor: props.busca, aoMudar: props.aoBuscar ?? (() => {}) }}
				total={{ total: props.total, daAba: contagem[props.abaAtiva], unidade: ['lead', 'leads'] }}
				ordem={props.ordem}
			/>
			{props.enviados?.length ? (
				<Painel
					// 21/12: o envio pode vir da gerente ou da distribuição automática; sem resposta, ele segue para outro
					titulo="Enviados para você"
					subtitulo="Aceite em até 5 minutos; sem resposta, o lead sai da sua lista"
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
						linhas={props.enviados.map((enviado, linha) => ({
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
								<RespostasDoEnvio
									key="acoes"
									linha={linha}
									respondendo={props.respondendo === enviado.id}
									aoAceitar={() => props.aoAceitar?.(enviado.id)}
									aoRecusar={() => props.aoRecusar?.(enviado.id)}
								/>,
							],
						}))}
					/>
				</Painel>
			) : null}
			{/* 125-D3 (C-22): sem o painel interno, a região da lista leva o nome da página e a nota é o subtítulo dele */}
			<section className="dwhub-lista-da-tela" aria-label={TITULO}>
				<p className="dwhub-lista-da-tela-nota" data-slot="nota-da-lista">
					Sua carteira · liberar a continuação não precisa de aprovação
				</p>
				<div className="dwhub-lista-da-tela-cartao">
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
								// o CPF saiu da coluna e foi à 2ª linha do nome (C-12, D-7)
								{ rotulo: 'LEAD', destaque: true, papel: 'titulo' },
								{ rotulo: 'MOTIVO DO BLOQUEIO', largura: 220, papel: 'contexto' },
								{ rotulo: 'ESPERA', largura: 90, papel: 'numero' },
								{ rotulo: 'SITUAÇÃO', largura: 170, papel: 'estado' },
								// 230 (era 190): cabe o botão da ação principal e o ⋯ (task 101, 125-B4)
								{ rotulo: 'AÇÕES', largura: 230, acoes: true, papel: 'acao' },
							]}
							linhas={props.leads.map(lead => {
								// o `data-lead` é o que `focoDeRetornoDoLead` acha para chegar ao ⋯ desta linha
								const titulo = lead.href ? (
									<Link key="nome" className="dwhub-celula-link" href={lead.href} data-lead={lead.id}>
										{lead.nome}
									</Link>
								) : (
									<span key="nome" data-lead={lead.id}>
										{lead.nome}
									</span>
								)
								// A 2ª linha do nome: a origem (só quando existe), o WhatsApp como link para a conversa (task 92: no
								// lead da captura, sem cliente para abrir, é o caminho até a pessoa) e o CPF mascarado (D-7). O lead da
								// captura não tem CPF ("—"): sem o que dizer, sem a 2ª linha.
								const pedacos = [
									lead.origem
										? {
												id: 'origem',
												no: <span data-slot="origem-do-lead">{lead.origem}</span>,
												inteira: true,
											}
										: null,
									lead.whatsapp
										? {
												id: 'whatsapp',
												no: (
													<BotaoWhatsApp
														forma="link"
														telefone={lead.whatsapp}
														rotulo={`WhatsApp ${lead.whatsapp}`}
														de={lead.nome}
													/>
												),
												inteira: true,
											}
										: null,
									lead.cpf && lead.cpf !== '—' ? { id: 'cpf', no: `CPF ${lead.cpf}`, inteira: true } : null,
								].filter(pedaco => pedaco !== null)
								return {
									id: lead.id,
									celulas: [
										pedacos.length ? (
											<span key="lead" className="dwhub-celula-em-duas-linhas">
												{titulo}
												<span data-slot="segunda-linha">{partesDaSegundaLinha(pedacos)}</span>
											</span>
										) : (
											titulo
										),
										// o motivo que a linha não tem (vazio, ou o travessão da API de antes) deixa a célula vazia: no cartão
										// do celular ela some, sem um "—" numa linha própria (125-BC-fix4, C-18)
										lead.motivo && lead.motivo !== '—' ? lead.motivo : null,
										lead.espera,
										<Selo key="estado" tom={ESTADO[lead.estado].tom}>
											{ESTADO[lead.estado].rotulo}
										</Selo>,
										<AcoesDaLinhaDoLead
											key="acoes"
											lead={lead}
											acoes={props}
											registrando={props.registrandoContato === lead.id}
											focoDeRetorno={regiaoDaLista}
										/>,
									],
								}
							})}
						/>
					</div>
					{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
				</div>
			</section>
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
			<AnimatePresence>
				{props.folha ? (
					<FolhaDoEnvio key={props.folha.id} {...props.folha} focoDeRetorno={focoDeRetorno} />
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
