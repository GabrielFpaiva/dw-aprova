import { BadgeDollarSign, Users } from 'lucide-react'
import Link from 'next/link'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import {
	CREDITOS_NA_CARTEIRA,
	type CreditoNaCarteira,
	seloNaCarteira,
	vazioDoCredito,
} from '@/lib/hub/creditoNaCarteira'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { linkDoWhatsApp } from '@/lib/hub/whatsapp'
import { Abas } from '../Abas'
import { BarraDeFiltros, type DimensaoDoFiltro } from '../BarraDeFiltros'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import type { EstadoDaTela } from '../EstadoDaTela'
import { CarregandoDoMiolo, FalhaDaLeitura } from '../EstadoDaTela'
import { type EtapaCliente, etapaDoCliente } from '../etapas'
import type { NavbarProps } from '../Navbar'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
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
	/** As opções do filtro de corretor (task 20): os corretores da carteira que quem lê vê. */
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
	aoBuscar?: (texto: string) => void
	/**
	 * A `trocar` da barra (o ✕ do chip, o painel, o "Limpar tudo"): recebe `corretor`, `credito` e `busca`, `null`
	 * tirando o filtro.
	 */
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	/** O `pagina.total` da leitura, para o "N de M" (M é a contagem da aba ativa); indefinido enquanto a lista relê. */
	total?: number
	/**
	 * Task 72: o filtro do crédito — a fila de quem espera a análise de crédito do Gerente. Fora do pen, só
	 * com a API que o aplica: sem ele, a barra tem só o corretor.
	 */
	filtroDeCredito?: {
		escolhido: CreditoNaCarteira | null
	}
}

const semTroca = () => {}

/** As opções do filtro do crédito (a de "todo crédito" é a primeira da folha, `todos`). */
const CREDITOS = CREDITOS_NA_CARTEIRA.map(c => ({ id: c.id, rotulo: c.rotulo }))

/**
 * As dimensões da barra da A03, na ordem do filtro de antes: o corretor e, com a API que o aplica, o crédito (125-A).
 * `ausenteDoCorretor` é o que o chip diz do corretor que a URL escolheu e as opções não têm.
 */
export function dimensoesDaCarteira(
	filtros: Pick<ClientesProps, 'corretores' | 'corretorId' | 'filtroDeCredito'>,
	ausenteDoCorretor = 'Corretor sem cliente',
): DimensaoDoFiltro[] {
	return [
		{
			chave: 'corretor',
			nome: 'Corretor',
			icone: Users,
			todos: 'Todos os corretores',
			opcoes: filtros.corretores ?? [],
			escolhido: filtros.corretorId ?? null,
			ausente: ausenteDoCorretor,
		},
		...(filtros.filtroDeCredito
			? [
					{
						chave: 'credito',
						nome: 'Crédito',
						icone: BadgeDollarSign,
						todos: 'Todo crédito',
						opcoes: CREDITOS,
						escolhido: filtros.filtroDeCredito.escolhido,
					},
				]
			: []),
	]
}

/** As abas da barra: "Todos" e uma por etapa. Sem `contagem` (a leitura falhou), só os rótulos. */
const abasDaCarteira = (contagem?: Record<AbaClientes, number>) =>
	ABAS.map(aba => ({ ...aba, ...(contagem ? { contagem: contagem[aba.id] } : {}) }))

/**
 * A A03 com a leitura da lista falhada (matriz de estados da 125-A): a mesma tela, com a barra de filtros no lugar de
 * sempre e a falha da leitura no lugar da carteira. Os chips do que a URL escolheu ficam à vista, para desfazer o filtro
 * que causou a falha. Sem a leitura não há lista de corretores (o chip diz "Corretor escolhido") nem contagem: as abas
 * ficam só com o rótulo, e o rodapé do painel diz "Não foi possível contar".
 *
 * É o mesmo componente da carteira (`Clientes`, com `erro`), e não outro: a barra tem de seguir montada na troca entre a
 * carteira e a falha, ou o painel aberto some e o foco do ✕ e da busca cai no `body`.
 */
export interface LeituraFalhaDaCarteiraProps
	extends Pick<
		ClientesProps,
		| 'escopo'
		| 'abaAtiva'
		| 'busca'
		| 'corretorId'
		| 'filtroDeCredito'
		| 'aoTrocarAba'
		| 'aoBuscar'
		| 'aoTrocarFiltros'
	> {
	navbar: ComponentProps<typeof EstadoDaTela>['navbar']
	/** A falha da leitura; `null` é a leitura que corre depois de a barra ter aparecido (o `carregando` entre a falha e a lista). */
	erro: Error | null
}

/**
 * A tela da leitura falhada, para o `Clientes` com `erro`. Os filhos do `TelaHub` seguem as posições da carteira
 * (cabeçalho, barra, miolo): só o miolo troca, e a barra é o 2º nos dois.
 */
function telaDaLeituraFalhada({ navbar, erro, escopo, ...barra }: LeituraFalhaDaCarteiraProps) {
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
			<Cabecalho titulo="Clientes" subtitulo={escopo ?? 'carteira de todos os corretores'} />
			<BarraDeFiltros
				abas={
					<Abas
						ativa={barra.abaAtiva}
						aoTrocar={aba => barra.aoTrocarAba?.(aba as AbaClientes)}
						abas={abasDaCarteira()}
					/>
				}
				dimensoes={dimensoesDaCarteira(barra, 'Corretor escolhido')}
				aoTrocar={barra.aoTrocarFiltros ?? semTroca}
				busca={{
					placeholder: 'Buscar por nome ou CPF',
					valor: barra.busca ?? '',
					aoMudar: barra.aoBuscar ?? semTroca,
				}}
				total={{ erro: erro !== null, unidade: ['cliente', 'clientes'] }}
			/>
			{erro ? <FalhaDaLeitura erro={erro} /> : <CarregandoDoMiolo />}
		</TelaHub>
	)
}

/**
 * A03 · Admin — clientes (pfG6f). Com `erro` (a leitura da lista falhou), a mesma tela com a falha no lugar da carteira:
 * os filhos do `TelaHub` ficam nas mesmas posições, e é isso que mantém a `BarraDeFiltros` montada na troca.
 */
export function Clientes(props: LeituraFalhaDaCarteiraProps): ReactElement
export function Clientes(props: ClientesProps): ReactElement
export function Clientes(entrada: ClientesProps | LeituraFalhaDaCarteiraProps) {
	// chamada, e não montada como componente: um elemento a mais no caminho remontaria a barra
	if ('erro' in entrada) return telaDaLeituraFalhada(entrada)
	const props = entrada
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
			/>
			{/*
			  A barra de filtros (125-A, C-2): as abas na 1ª linha; a busca, o "Filtrar (n)" com o corretor e o crédito, os
			  chips e o "N de M" na de baixo. O corretor e o crédito saíram do cabeçalho.
			*/}
			<BarraDeFiltros
				abas={
					<Abas
						ativa={props.abaAtiva}
						aoTrocar={aba => props.aoTrocarAba?.(aba as AbaClientes)}
						abas={abasDaCarteira(props.contagem)}
					/>
				}
				dimensoes={dimensoesDaCarteira(props)}
				aoTrocar={props.aoTrocarFiltros ?? semTroca}
				busca={{
					placeholder: 'Buscar por nome ou CPF',
					valor: props.busca ?? '',
					aoMudar: props.aoBuscar ?? semTroca,
				}}
				total={{
					total: props.total,
					daAba: props.contagem[props.abaAtiva],
					unidade: ['cliente', 'clientes'],
				}}
			/>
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
