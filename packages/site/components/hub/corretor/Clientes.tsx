import { Funnel, Plus, UserPlus } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { seloNaCarteira } from '@/lib/hub/creditoNaCarteira'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { linkDoWhatsApp } from '@/lib/hub/whatsapp'
import { Abas } from '../Abas'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { ETAPA_CLIENTE, type EtapaCliente, seloDesconhecido } from '../etapas'
import { partesDaSegundaLinha } from '../gerente/Leads'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

/** O título da página, e o nome da região da lista (125-D3, C-22): os e2e e o leitor de tela a acham por ele. */
const TITULO = 'Meus clientes'

/**
 * A etapa da A03 mais as que a B04 precisa distinguir. `SIMULACAO_PRONTA` é da simulação por PDF:
 * o processo vivo está em `SIMULACAO`, e o corretor já pode mostrar a simulação ao cliente.
 */
export type EtapaDoCliente =
	| EtapaCliente
	| 'SEM_CONTATO'
	| 'TROCA_SOLICITADA'
	| 'DOCUMENTOS'
	| 'SIMULACAO_PRONTA'

const ETAPA: Record<EtapaDoCliente, { rotulo: string; tom: TomSelo }> = {
	...ETAPA_CLIENTE,
	SEM_CONTATO: { rotulo: 'Sem contato', tom: 'danger' },
	TROCA_SOLICITADA: { rotulo: 'Troca solicitada', tom: 'warn' },
	DOCUMENTOS: { rotulo: 'Documentos', tom: 'warn' },
	SIMULACAO_PRONTA: { rotulo: 'Simulação pronta', tom: 'info' },
}

export type AbaDeClientes = 'TODOS' | 'EM_NEGOCIACAO' | 'AGUARDANDO_DOCUMENTO' | 'SEM_NEGOCIACAO'

/**
 * As etapas que cada aba junta, na ordem do caminho — as mesmas de `ABAS_DA_CARTEIRA_DO_CORRETOR`, na
 * API. O seletor "Todas as etapas" oferece as da aba aberta: escolher uma etapa de fora dela daria
 * sempre a lista vazia.
 */
const EM_NEGOCIACAO: readonly EtapaDoCliente[] = [
	'NEGOCIACAO_INICIADA',
	'SIMULACAO_PRONTA',
	'FINANCIAMENTO',
	'INCONFORME',
	'CONFORME',
	'TROCA_SOLICITADA',
	'CONTRATO_ASSINADO',
	// task 41: a aba da API (`ABAS_DA_CARTEIRA_DO_CORRETOR`) põe o entregue com o contrato assinado
	'IMOVEL_ENTREGUE',
]
const SEM_NEGOCIACAO: readonly EtapaDoCliente[] = [
	'SEM_CONTATO',
	'SEM_NEGOCIACAO',
	'INTERESSE_RECEBIDO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
]

export const ETAPAS_DA_ABA: Record<AbaDeClientes, readonly EtapaDoCliente[]> = {
	TODOS: [...SEM_NEGOCIACAO, 'DOCUMENTOS', ...EM_NEGOCIACAO],
	EM_NEGOCIACAO,
	AGUARDANDO_DOCUMENTO: ['DOCUMENTOS'],
	SEM_NEGOCIACAO,
}

const ABAS: { id: AbaDeClientes; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'EM_NEGOCIACAO', rotulo: 'Em negociação' },
	{ id: 'AGUARDANDO_DOCUMENTO', rotulo: 'Aguardando documento' },
	{ id: 'SEM_NEGOCIACAO', rotulo: 'Sem negociação' },
]

export interface ClienteDoCorretor {
	id: string
	nome: string
	/** Para onde o nome leva (o detalhe, A04); sem ele o nome é só texto, como na story. */
	href?: string
	/** Já mascarado. */
	cpf: string
	/** "Reserva do Vale · T2 · 704"; null some da 2ª linha do nome. */
	unidade: string | null
	correspondente: string | null
	/** "há 2 h" */
	atualizado: string
	etapa: EtapaDoCliente
	/** Para onde o selo da etapa leva (a negociação, B08); sem ele o selo é só selo. */
	negociacaoHref?: string
	/** Completo, para o WhatsApp da 2ª linha do nome; sem telefone utilizável, a parte some. */
	telefone: string | null
	/**
	 * Task 72: a etiqueta do crédito (`CreditoNaCarteira`), que troca o selo "Financiamento" por
	 * "Aguardando análise" ou "Crédito não aprovado". Ausente, o selo da etapa, como no pen.
	 */
	credito?: string | null
}

export interface ClientesDoCorretorProps {
	/** Task 42: a paginação abaixo da lista (C · Paginação); só aparece com mais de uma página. */
	paginacao?: PaginacaoProps
	iniciais: string
	contagem: Record<AbaDeClientes, number>
	abaAtiva: AbaDeClientes
	busca: string
	/** O seletor "Todas as etapas" (task 20): null é todas. */
	etapa?: EtapaDoCliente | null
	clientes: ClienteDoCorretor[]
	aoTrocarAba?: (aba: AbaDeClientes) => void
	aoFiltrarEtapa?: (etapa: EtapaDoCliente | null) => void
	aoBuscar?: (texto: string) => void
	/** O botão da navbar, que leva à B14: nunca falta, o botão sempre age (spec 2026-09-25, decisão 3). */
	aoNovoCliente: () => void
}

/** B04 · Corretor — meus clientes (nHnV7). */
export function ClientesDoCorretor(props: ClientesDoCorretorProps) {
	const etapas = comTodos(
		'Todas as etapas',
		ETAPAS_DA_ABA[props.abaAtiva].map(id => ({ id, rotulo: ETAPA[id].rotulo })),
	)
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'clientes',
				iniciais: props.iniciais,
				acao: {
					rotulo: 'Novo cliente',
					icone: UserPlus,
					iconeNoCelular: Plus,
					aoClicar: props.aoNovoCliente,
				},
			}}
		>
			<Cabecalho
				titulo={TITULO}
				subtitulo={`${props.contagem.TODOS} ${props.contagem.TODOS === 1 ? 'cliente' : 'clientes'} na sua carteira`}
			>
				<Seletor
					icone={Funnel}
					nome="Filtrar por etapa"
					rotulo={rotuloDoFiltro(etapas, props.etapa ?? null, 'Todas as etapas')}
					opcoes={etapas}
					aoEscolher={id => props.aoFiltrarEtapa?.((id || null) as EtapaDoCliente | null)}
				/>
				<Link className="dwhub-cabecalho-atalho" href="/dwhub/interesses">
					Interesses
				</Link>
			</Cabecalho>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDeClientes)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			>
				<Busca
					placeholder="Buscar por nome ou CPF"
					largura={300}
					valor={props.busca}
					aoMudar={props.aoBuscar}
				/>
			</Abas>
			{/* 125-D3 (C-22): sem o painel interno, a região da lista leva o nome da página e a nota é o subtítulo dele */}
			<section className="dwhub-lista-da-tela" aria-label={TITULO}>
				<p className="dwhub-lista-da-tela-nota" data-slot="nota-da-lista">
					Etapa comercial mais recente de cada cliente
				</p>
				<div className="dwhub-lista-da-tela-cartao">
					<Tabela
						respiro={12}
						vazio={
							props.busca
								? 'Nenhum cliente com esse nome ou CPF.'
								: props.etapa
									? `Nenhum cliente na etapa "${ETAPA[props.etapa].rotulo}".`
									: props.abaAtiva === 'TODOS'
										? 'Nenhum cliente na sua carteira ainda.'
										: 'Nenhum cliente nesta etapa.'
						}
						// 125-B (D-7, C-13): o nome com a 2ª linha (unidade, WhatsApp, CPF mascarado, correspondente) e a etapa logo depois
						colunas={[
							{ rotulo: 'CLIENTE', destaque: true, papel: 'titulo' },
							// 220: cabe "Aguardando assinatura" (#93), mais longo que o pen.
							{ rotulo: 'ETAPA', largura: 220, papel: 'estado' },
							{ rotulo: 'ATUALIZADO', largura: 110, alinhar: 'right', papel: 'numero' },
						]}
						linhas={props.clientes.map(cliente => ({
							id: cliente.id,
							href: cliente.href,
							celulas: [
								<span key="nome" className="dwhub-celula-em-duas-linhas">
									{cliente.href ? (
										<Link className="dwhub-celula-link" href={cliente.href}>
											{cliente.nome}
										</Link>
									) : (
										<span>{cliente.nome}</span>
									)}
									<SegundaLinhaDoNome
										partes={[
											{ id: 'unidade', no: cliente.unidade },
											{
												id: 'contato',
												// sem telefone utilizável, não há o que mostrar (antes era o travessão da coluna CONTATO)
												no: linkDoWhatsApp(cliente.telefone) ? (
													<BotaoWhatsApp forma="link" telefone={cliente.telefone} de={cliente.nome} />
												) : null,
												inteira: true,
											},
											{ id: 'cpf', no: `CPF ${cliente.cpf}`, inteira: true },
											{
												id: 'correspondente',
												no: cliente.correspondente ? `corresp. ${cliente.correspondente}` : null,
											},
										]}
									/>
								</span>,
								<EtapaDaLinha key="etapa" cliente={cliente} />,
								cliente.atualizado,
							],
						}))}
					/>
					{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
				</div>
			</section>
		</TelaHub>
	)
}

/**
 * A 2ª linha do nome (125-B, D-7): as partes que a linha tem, separadas por "·"; a que falta não deixa travessão.
 * A de tamanho fixo (WhatsApp, CPF) vai inteira; a unidade e o correspondente, de texto livre, quebram entre as
 * palavras (`partesDaSegundaLinha`, 125-BC-fix4 e fix5).
 */
function SegundaLinhaDoNome({
	partes,
}: {
	partes: { id: string; no: ReactNode | null; inteira?: boolean }[]
}) {
	const presentes = partes.filter(({ no }) => no !== null && no !== '')
	return <span data-slot="segunda-linha">{partesDaSegundaLinha(presentes)}</span>
}

/** O selo da etapa (ou do crédito, task 72), com o link da negociação quando há. */
function EtapaDaLinha({ cliente }: { cliente: ClienteDoCorretor }) {
	// a etapa vem da API, que pode subir antes do site com uma etapa nova (task 41)
	const selo = seloNaCarteira(ETAPA[cliente.etapa] ?? seloDesconhecido(cliente.etapa), cliente.credito)
	if (!cliente.negociacaoHref) return <Selo tom={selo.tom}>{selo.rotulo}</Selo>
	return (
		<Link
			className="dwhub-celula-link"
			href={cliente.negociacaoHref}
			aria-label={`${selo.rotulo}: abrir a negociação de ${cliente.nome}`}
		>
			<Selo tom={selo.tom}>{selo.rotulo}</Selo>
		</Link>
	)
}
