import { BadgeDollarSign, Users } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import {
	CREDITOS_NA_CARTEIRA,
	type CreditoNaCarteira,
	seloNaCarteira,
	vazioDoCredito,
} from '@/lib/hub/creditoNaCarteira'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { linkDoWhatsApp } from '@/lib/hub/whatsapp'
import { Abas } from '../Abas'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { type EtapaCliente, etapaDoCliente } from '../etapas'
import type { NavbarProps } from '../Navbar'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Seletor } from '../Seletor'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { partesDaSegundaLinha } from './Leads'

/** O título da página, e o nome da região da lista (125-D3, C-22): os e2e e o leitor de tela a acham por ele. */
const TITULO = 'Clientes'

export type AbaClientes = 'TODOS' | 'EM_NEGOCIACAO' | 'FINANCIAMENTO' | 'CONTRATO_ASSINADO' | 'SEM_NEGOCIACAO'

const ABAS: { id: AbaClientes; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'EM_NEGOCIACAO', rotulo: 'Em negociação' },
	{ id: 'FINANCIAMENTO', rotulo: 'Financiamento' },
	{ id: 'CONTRATO_ASSINADO', rotulo: 'Contrato assinado' },
	{ id: 'SEM_NEGOCIACAO', rotulo: 'Sem negociação' },
]

export interface ClienteNaCarteira {
	id: string
	nome: string
	/** Para onde o nome leva (o detalhe, A04); sem ele o nome é só texto, como na story. */
	href?: string
	/** Já mascarado. */
	cpf: string
	/** "Reserva do Vale · T2 · 704"; null some da 2ª linha do nome. */
	unidade: string | null
	corretor: string
	correspondente: string | null
	/** "há 2 h" */
	atualizado: string
	etapa: EtapaCliente
	/**
	 * Task 72: a etiqueta do crédito (`CreditoNaCarteira`), que troca o selo "Financiamento" por
	 * "Aguardando análise" ou "Crédito não aprovado". Ausente, o selo da etapa, como no pen.
	 */
	credito?: string | null
	/**
	 * Task 92: o WhatsApp do cliente, só dígitos; `null` sem telefone. Aparece na 2ª linha do nome; sem
	 * telefone utilizável, ou ausente (a API de antes), a parte some.
	 */
	whatsapp?: string | null
}

export interface ClientesProps {
	/** Task 42: a paginação abaixo da lista (C · Paginação); só aparece com mais de uma página. */
	paginacao?: PaginacaoProps
	iniciais: string
	/** "carteira de todos os corretores" para o administrador. */
	escopo?: string
	contagem: Record<AbaClientes, number>
	abaAtiva: AbaClientes
	/** As opções do seletor "Todos os corretores" (task 20): os corretores da carteira que quem lê vê. */
	corretores?: readonly { id: string; rotulo: string }[]
	/** O corretor escolhido; null é todos. */
	corretorId?: string | null
	/** O texto da busca "Buscar por nome ou CPF" (task 20), que vai à API. */
	busca?: string
	clientes: ClienteNaCarteira[]
	/**
	 * O que a navbar muda quando quem abre não é o administrador: o correspondente vê a mesma
	 * tela, recortada nos processos dele, com o menu reduzido (C01–C07).
	 */
	navbarDoPapel?: Partial<Pick<NavbarProps, 'areas' | 'perfilHref' | 'perfilRotulo' | 'acao'>>
	aoTrocarAba?: (aba: AbaClientes) => void
	aoFiltrarCorretor?: (id: string | null) => void
	aoBuscar?: (texto: string) => void
	/**
	 * Task 72: o filtro do crédito — a fila de quem espera a análise de crédito do Gerente. Fora do pen, só
	 * com a API que o aplica: sem ele, o cabeçalho é o do pen.
	 */
	filtroDeCredito?: {
		escolhido: CreditoNaCarteira | null
		aoFiltrar?: (credito: CreditoNaCarteira | null) => void
	}
}

/** A03 · Admin — clientes (pfG6f). */
export function Clientes(props: ClientesProps) {
	// a API da task 92 manda o campo em toda linha (nulo sem telefone); a de antes, em nenhuma
	const comContato = props.clientes.some(cliente => cliente.whatsapp !== undefined)
	return (
		<TelaHub
			navbar={{
				ativa: 'clientes',
				iniciais: props.iniciais,
				...props.navbarDoPapel,
			}}
		>
			<Cabecalho
				titulo={TITULO}
				subtitulo={`${props.contagem.TODOS} clientes · ${props.escopo ?? 'carteira de todos os corretores'}`}
			>
				{props.filtroDeCredito ? (
					<div className="dwhub-filtros" data-slot="filtro-do-credito">
						<Seletor
							icone={BadgeDollarSign}
							nome="Filtrar pelo crédito"
							rotulo={rotuloDoFiltro(CREDITOS, props.filtroDeCredito.escolhido, 'Todo crédito')}
							opcoes={CREDITOS}
							aoEscolher={id => props.filtroDeCredito?.aoFiltrar?.((id || null) as CreditoNaCarteira | null)}
						/>
						<SeletorDeCorretor {...props} />
					</div>
				) : (
					<SeletorDeCorretor {...props} />
				)}
			</Cabecalho>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaClientes)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			>
				<Busca
					placeholder="Buscar por nome ou CPF"
					largura={300}
					valor={props.busca}
					aoMudar={texto => props.aoBuscar?.(texto)}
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
							props.busca?.trim()
								? 'Nenhum cliente com esse nome ou CPF.'
								: props.filtroDeCredito?.escolhido
									? vazioDoCredito(props.filtroDeCredito.escolhido)
									: props.corretorId
										? props.abaAtiva === 'TODOS'
											? 'Nenhum cliente na carteira deste corretor.'
											: 'Nenhum cliente deste corretor nesta etapa.'
										: props.abaAtiva === 'TODOS'
											? 'Nenhum cliente na carteira ainda.'
											: 'Nenhum cliente nesta etapa.'
						}
						// 125-B (D-7, C-13): o nome com a 2ª linha (unidade, WhatsApp, CPF mascarado) e a etapa logo depois
						colunas={[
							{ rotulo: 'CLIENTE', destaque: true, papel: 'titulo' },
							// 220: cabe "Aguardando assinatura" (#93), mais longo que o pen.
							{ rotulo: 'ETAPA', largura: 220, papel: 'estado' },
							{ rotulo: 'EQUIPE', largura: 180, papel: 'contexto' },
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
												// a API da task 92 manda o campo em toda linha; sem telefone utilizável, não há o que mostrar
												no:
													comContato && linkDoWhatsApp(cliente.whatsapp) ? (
														<BotaoWhatsApp
															forma="link"
															telefone={cliente.whatsapp ?? null}
															de={cliente.nome}
														/>
													) : null,
												inteira: true,
											},
											{ id: 'cpf', no: `CPF ${cliente.cpf}`, inteira: true },
										]}
									/>
								</span>,
								<SeloDaEtapa key="etapa" cliente={cliente} />,
								<span key="equipe" className="dwhub-celula-em-duas-linhas">
									<span>{cliente.corretor}</span>
									{cliente.correspondente ? (
										<span data-slot="segunda-linha">{`corresp. ${cliente.correspondente}`}</span>
									) : null}
								</span>,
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

/** As opções do filtro do crédito, com a de "todo" no topo. */
const CREDITOS = comTodos(
	'Todo crédito',
	CREDITOS_NA_CARTEIRA.map(c => ({ id: c.id, rotulo: c.rotulo })),
)

function SeletorDeCorretor(props: ClientesProps) {
	const corretores = comTodos('Todos os corretores', props.corretores ?? [])
	return (
		<Seletor
			icone={Users}
			nome="Filtrar por corretor"
			rotulo={rotuloDoFiltro(
				corretores,
				props.corretorId ?? null,
				'Todos os corretores',
				'Corretor sem cliente',
			)}
			opcoes={corretores}
			aoEscolher={id => props.aoFiltrarCorretor?.(id || null)}
		/>
	)
}

/**
 * A 2ª linha do nome (125-B, D-7): as partes que a linha tem, separadas por "·"; a que falta não deixa travessão.
 * A de tamanho fixo (WhatsApp, CPF) vai inteira; a unidade, de texto livre, quebra entre as palavras
 * (`partesDaSegundaLinha`, 125-BC-fix4 e fix5).
 */
function SegundaLinhaDoNome({
	partes,
}: {
	partes: { id: string; no: ReactNode | null; inteira?: boolean }[]
}) {
	const presentes = partes.filter(({ no }) => no !== null && no !== '')
	return <span data-slot="segunda-linha">{partesDaSegundaLinha(presentes)}</span>
}

/** O selo da etapa, ou o do crédito (task 72) quando a linha tem um. */
function SeloDaEtapa({ cliente }: { cliente: ClienteNaCarteira }) {
	const selo = seloNaCarteira(etapaDoCliente(cliente.etapa), cliente.credito)
	return <Selo tom={selo.tom}>{selo.rotulo}</Selo>
}
