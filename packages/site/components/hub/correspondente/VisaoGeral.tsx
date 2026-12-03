import { Building2, Clock3, TriangleAlert, UserRoundX } from 'lucide-react'
import Link from 'next/link'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { type AcaoNaFila, acaoNaFila, type SituacaoNaFila, situacaoNaFila } from './situacoes'

export interface ProcessoNaFilaDoCorrespondente {
	id: string
	cliente: string
	unidade: string
	/** null enquanto a Caixa não deu protocolo: vira travessão. */
	protocolo: string | null
	/** "2 d", "6 h", "hoje" */
	paradoHa: string
	situacao: SituacaoNaFila
	acao: AcaoNaFila
	/** Para onde a ação leva. */
	href?: string
	/** A C02 do processo: a linha e o nome do cliente abrem ela. */
	processoHref?: string
}

/** Um lead cuja triagem o Gerente delegou a este correspondente (task 62). */
export interface LeadParaTriar {
	id: string
	nome: string
	/** "529.982.247-25"; travessão no lead da captura, que ainda não tem CPF. */
	cpf: string
	/** Só dígitos; sem ele, o travessão do `BotaoWhatsApp`. */
	whatsapp: string | null
	/** "Instagram"; travessão sem origem. */
	origem: string
	/** "2 d" */
	delegadoHa: string
	/** A triagem anterior, quando o Gerente pediu outra opinião ("Pendente"). */
	triagemAnterior: string | null
}

/** Uma pré-análise aberta com este correspondente (task 106.5, C-E18). */
export interface PreAnaliseNaC01 {
	clienteId: string
	cliente: string
	/** "há 4 dias" */
	haQuanto: string
	/** Quantos documentos aguardam a revisão dele. */
	aguardando: number
	/** Os que aguardam: cada um é link para a C03. */
	documentos: { id: string; nome: string; href: string }[]
}

export interface VisaoGeralCorrespondenteProps {
	iniciais: string
	/** "Bom dia, Rodrigo" */
	saudacao: string
	/** As opções do seletor "Todos os empreendimentos" (task 20): os dos processos abertos dele. */
	empreendimentos?: readonly { id: string; rotulo: string }[]
	/** O empreendimento escolhido; null é todos. */
	empreendimentoId?: string | null
	aoFiltrarEmpreendimento?: (id: string | null) => void
	total: number
	esperamVoce: { valor: number; detalhe: string }
	emAnalise: { valor: number; detalhe: string }
	pendencias: { valor: number; detalhe: string }
	processos: ProcessoNaFilaDoCorrespondente[]
	/** Task 106.5: o painel "Pré-análises". Sem a chave (a API de antes) ele não aparece; vazio diz que não há. */
	preAnalises?: PreAnaliseNaC01[]
	/** O correspondente só alcança Visão geral, Clientes e Financiamentos. */
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	/** Task 62: os leads que o Gerente mandou triar. O painel só aparece com algum. */
	triagens?: LeadParaTriar[]
	aoTriar?: (id: string) => void
}

/**
 * C01 · Correspondente — visão geral (P4p8F). Sem botão verde desde a task 55: a simulação nasce do
 * processo (o "Cadastrar simulação" da fila e a C02), e o "Nova simulação" segue na A07.
 */
export function VisaoGeral(props: VisaoGeralCorrespondenteProps) {
	const empreendimentos = comTodos('Todos os empreendimentos', props.empreendimentos ?? [])
	return (
		<TelaHub
			navbar={{
				ativa: 'visao-geral',
				areas: AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
			}}
		>
			<Cabecalho
				titulo={props.saudacao}
				subtitulo={`${props.total} ${props.total === 1 ? 'processo atribuído' : 'processos atribuídos'} · ${props.esperamVoce.valor} esperam ação sua`}
			>
				<Seletor
					icone={Building2}
					nome="Filtrar por empreendimento"
					rotulo={rotuloDoFiltro(
						empreendimentos,
						props.empreendimentoId ?? null,
						'Todos os empreendimentos',
						'Empreendimento sem processo aberto',
					)}
					opcoes={empreendimentos}
					// ligado com o empreendimento escolhido, inclusive o que saiu das opções (125-A, D-5)
					ativo={!!props.empreendimentoId}
					aoEscolher={id => props.aoFiltrarEmpreendimento?.(id || null)}
				/>
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="ESPERAM VOCÊ"
					icone={TriangleAlert}
					valor={String(props.esperamVoce.valor)}
					detalhe={props.esperamVoce.detalhe}
				/>
				<Indicador
					rotulo="EM ANÁLISE"
					icone={Clock3}
					valor={String(props.emAnalise.valor)}
					detalhe={props.emAnalise.detalhe}
				/>
				<Indicador
					rotulo="NÃO ESTÃO EM CONFORMIDADE"
					icone={UserRoundX}
					valor={String(props.pendencias.valor)}
					detalhe={props.pendencias.detalhe}
				/>
			</div>
			{props.preAnalises ? <PainelDePreAnalises preAnalises={props.preAnalises} /> : null}
			<Painel
				titulo="Sua fila"
				subtitulo="O que espera você, depois o que não está em conformidade, depois análise; em cada grupo, o parado há mais tempo primeiro"
				// com a fila vazia, "Ver todos os 0" levaria a uma lista vazia
				acao={
					props.total > 0
						? {
								// a fila (A07) não tem o recorte por empreendimento: com ele, o número não seria o dela
								rotulo: props.empreendimentoId ? 'Ver a fila inteira' : `Ver todos os ${props.total}`,
								href: '/dwhub/financiamentos',
							}
						: undefined
				}
			>
				<Tabela
					respiro={12}
					vazio={
						props.empreendimentoId
							? 'Nenhum processo seu neste empreendimento agora.'
							: 'Nenhum processo esperando por você agora.'
					}
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						{ rotulo: 'UNIDADE', largura: 210 },
						{ rotulo: 'PROTOCOLO', largura: 130 },
						// 120: o título numa linha só. 220: cabe "Aguardando assinatura" (#93), mais longo que o pen.
						{ rotulo: 'PARADO HÁ', largura: 120, alinhar: 'right' },
						{ rotulo: 'ETAPA', largura: 220 },
						{ rotulo: 'AÇÃO', largura: 150, acoes: true },
					]}
					linhas={props.processos.map(p => ({
						id: p.id,
						href: p.processoHref,
						celulas: [
							p.processoHref ? (
								<Link key="cliente" className="dwhub-celula-link" href={p.processoHref}>
									{p.cliente}
								</Link>
							) : (
								p.cliente
							),
							p.unidade,
							p.protocolo ?? '—',
							p.paradoHa,
							<Selo key="situacao" tom={situacaoNaFila(p.situacao).tom}>
								{situacaoNaFila(p.situacao).rotulo}
							</Selo>,
							p.href ? (
								<Link
									key="acao"
									className="dwhub-link"
									data-slot="link"
									href={p.href}
									aria-label={`${acaoNaFila(p.acao)}: ${p.cliente}`}
								>
									{acaoNaFila(p.acao)}
								</Link>
							) : (
								<span key="acao" className="dwhub-link" data-slot="link">
									{acaoNaFila(p.acao)}
								</span>
							),
						],
					}))}
				/>
			</Painel>
			{props.triagens?.length ? <PainelDeTriagens triagens={props.triagens} aoTriar={props.aoTriar} /> : null}
		</TelaHub>
	)
}

/**
 * Task 106.5 (Nq1sM, com pré-análises; RE0lx, vazio): o cliente que mandou os documentos do onboarding e ainda não
 * tem negociação. Cada documento aguardando abre a C03; o painel lê a mesma visão geral, então a releitura de 30 s
 * da C01 o mantém em dia.
 */
function PainelDePreAnalises({ preAnalises }: { preAnalises: PreAnaliseNaC01[] }) {
	return (
		<Painel titulo="Pré-análises">
			{preAnalises.length === 0 ? (
				<p className="dwhub-vazio">Nenhuma pré-análise com você.</p>
			) : (
				preAnalises.map(p => (
					<div key={p.clienteId} className="dwhub-pre-analise">
						<strong>{p.cliente}</strong>
						<span>{p.haQuanto}</span>
						<span>{plural(p.aguardando, 'documento aguardando', 'documentos aguardando')}</span>
						<div className="dwhub-pre-analise-documentos">
							{p.documentos.map(d => (
								<Link
									key={d.id}
									className="dwhub-link"
									data-slot="link"
									href={d.href}
									// o leitor de tela lista os links sem a linha: "Contracheque" de dois clientes se repete (WCAG 2.4.4)
									aria-label={`${d.nome}: ${p.cliente}`}
								>
									{d.nome}
								</Link>
							))}
						</div>
					</div>
				))
			)}
		</Painel>
	)
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/**
 * Os leads que o Gerente delegou para triar (task 62, decisão 5). O pen não o desenha: nasce com a task,
 * com o `Painel` e a `Tabela` da própria C01, e só aparece quando há o que triar — a C01 sem delegação
 * fica como no pen. A linha sai quando ele tria.
 */
function PainelDeTriagens({
	triagens,
	aoTriar,
}: {
	triagens: LeadParaTriar[]
	aoTriar?: (id: string) => void
}) {
	return (
		<Painel
			titulo="Leads para triar"
			subtitulo="O Gerente pediu que você olhe o nome destas pessoas; a delegação mais antiga primeiro"
		>
			<Tabela
				respiro={12}
				colunas={[
					{ rotulo: 'LEAD', destaque: true },
					{ rotulo: 'CPF', largura: 150 },
					{ rotulo: 'CONTATO', largura: 130 },
					{ rotulo: 'ORIGEM', largura: 130 },
					{ rotulo: 'DELEGADO HÁ', largura: 120, alinhar: 'right' },
					{ rotulo: 'AÇÃO', largura: 150, acoes: true },
				]}
				linhas={triagens.map(t => ({
					id: t.id,
					celulas: [
						t.triagemAnterior ? (
							<span key="nome" className="dwhub-lead-com-origem">
								{t.nome}
								<Selo tom="neutro">{`antes: ${t.triagemAnterior}`}</Selo>
							</span>
						) : (
							t.nome
						),
						t.cpf,
						<BotaoWhatsApp key="contato" telefone={t.whatsapp} forma="link" de={t.nome} />,
						t.origem,
						t.delegadoHa,
						<LinkDeAcao
							key="acao"
							rotulo={`Triar: ${t.nome}`}
							aoClicar={aoTriar ? () => aoTriar(t.id) : undefined}
						>
							Triar
						</LinkDeAcao>,
					],
				}))}
			/>
		</Painel>
	)
}
