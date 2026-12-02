import { Funnel, Plus, UserPlus } from 'lucide-react'
import Link from 'next/link'
import type { ComponentProps, ReactElement } from 'react'
import { seloNaCarteira } from '@/lib/hub/creditoNaCarteira'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { Abas } from '../Abas'
import { BarraDeFiltros, type DimensaoDoFiltro } from '../BarraDeFiltros'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import type { EstadoDaTela } from '../EstadoDaTela'
import { CarregandoDoMiolo, FalhaDaLeitura } from '../EstadoDaTela'
import { ETAPA_CLIENTE, type EtapaCliente, seloDesconhecido } from '../etapas'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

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
 * API. O filtro de etapa da barra oferece as da aba aberta: escolher uma etapa de fora dela daria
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
	/** "Reserva do Vale · T2 · 704"; null vira travessão. */
	unidade: string | null
	correspondente: string | null
	/** "há 2 h" */
	atualizado: string
	etapa: EtapaDoCliente
	/** Para onde o selo da etapa leva (a negociação, B08); sem ele o selo é só selo. */
	negociacaoHref?: string
	/** Completo, para o WhatsApp da coluna CONTATO; sem ele, travessão. */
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
	/** A etapa do filtro da barra (task 20): null é todas. */
	etapa?: EtapaDoCliente | null
	clientes: ClienteDoCorretor[]
	aoTrocarAba?: (aba: AbaDeClientes) => void
	aoBuscar?: (texto: string) => void
	/** A `trocar` da barra (o ✕ do chip, o painel, o "Limpar tudo"): recebe `etapa` e `busca`, `null` tirando o filtro. */
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	/** O `pagina.total` da leitura, para o "N de M" (M é a contagem da aba ativa); indefinido enquanto a lista relê. */
	total?: number
	/** O botão da navbar, que leva à B14: nunca falta, o botão sempre age (spec 2026-09-25, decisão 3). */
	aoNovoCliente: () => void
}

const semTroca = () => {}

/** A dimensão da barra da B04: a etapa, entre as da aba aberta. */
export function dimensoesDosClientes(
	filtros: Pick<ClientesDoCorretorProps, 'abaAtiva' | 'etapa'>,
): DimensaoDoFiltro[] {
	return [
		{
			chave: 'etapa',
			nome: 'Etapa',
			icone: Funnel,
			todos: 'Todas as etapas',
			opcoes: ETAPAS_DA_ABA[filtros.abaAtiva].map(id => ({ id, rotulo: ETAPA[id].rotulo })),
			escolhido: filtros.etapa ?? null,
		},
	]
}

/** As abas da barra: "Todos" e uma por situação. Sem `contagem` (a leitura falhou), só os rótulos. */
const abasDosClientes = (contagem?: Record<AbaDeClientes, number>) =>
	ABAS.map(aba => ({ ...aba, ...(contagem ? { contagem: contagem[aba.id] } : {}) }))

/**
 * A B04 com a leitura da lista falhada (matriz de estados da 125-A): a mesma tela, com a barra de filtros no lugar de
 * sempre e a falha da leitura no lugar da carteira. O chip da etapa da URL fica à vista, para desfazer o filtro que
 * causou a falha. Sem a leitura não há contagem: as abas ficam só com o rótulo, e o rodapé do painel diz "Não foi
 * possível contar".
 *
 * É o mesmo componente da carteira (`ClientesDoCorretor`, com `erro`), e não outro: a barra tem de seguir montada na
 * troca entre a carteira e a falha, ou o painel aberto some e o foco do ✕ e da busca cai no `body`.
 */
export interface LeituraFalhaDosClientesProps
	extends Pick<
		ClientesDoCorretorProps,
		'abaAtiva' | 'busca' | 'etapa' | 'aoTrocarAba' | 'aoBuscar' | 'aoTrocarFiltros'
	> {
	navbar: ComponentProps<typeof EstadoDaTela>['navbar']
	/** A falha da leitura; `null` é a leitura que corre depois de a barra ter aparecido (o `carregando` entre a falha e a lista). */
	erro: Error | null
}

/**
 * A tela da leitura falhada, para o `ClientesDoCorretor` com `erro`. Os filhos do `TelaHub` seguem as posições da
 * carteira (cabeçalho, barra, miolo): só o miolo troca, e a barra é o 2º nos dois.
 */
function telaDaLeituraFalhada({ navbar, erro, ...barra }: LeituraFalhaDosClientesProps) {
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
			<Cabecalho titulo="Meus clientes" subtitulo="Os clientes da sua carteira" />
			<BarraDeFiltros
				abas={
					<Abas
						ativa={barra.abaAtiva}
						aoTrocar={aba => barra.aoTrocarAba?.(aba as AbaDeClientes)}
						abas={abasDosClientes()}
					/>
				}
				dimensoes={dimensoesDosClientes(barra)}
				aoTrocar={barra.aoTrocarFiltros ?? semTroca}
				busca={{
					placeholder: 'Buscar por nome ou CPF',
					valor: barra.busca,
					aoMudar: barra.aoBuscar ?? semTroca,
				}}
				total={{ erro: erro !== null, unidade: ['cliente', 'clientes'] }}
			/>
			{erro ? <FalhaDaLeitura erro={erro} /> : <CarregandoDoMiolo />}
		</TelaHub>
	)
}

/**
 * B04 · Corretor — meus clientes (nHnV7). Com `erro` (a leitura da lista falhou), a mesma tela com a falha no lugar da
 * carteira: os filhos do `TelaHub` ficam nas mesmas posições, e é isso que mantém a `BarraDeFiltros` montada na troca.
 */
export function ClientesDoCorretor(props: LeituraFalhaDosClientesProps): ReactElement
export function ClientesDoCorretor(props: ClientesDoCorretorProps): ReactElement
export function ClientesDoCorretor(entrada: ClientesDoCorretorProps | LeituraFalhaDosClientesProps) {
	// chamada, e não montada como componente: um elemento a mais no caminho remontaria a barra
	if ('erro' in entrada) return telaDaLeituraFalhada(entrada)
	const props = entrada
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
				titulo="Meus clientes"
				subtitulo={`${props.contagem.TODOS} ${props.contagem.TODOS === 1 ? 'cliente' : 'clientes'} na sua carteira`}
			/>
			{/*
			  A barra de filtros (125-A, C-2): as abas na 1ª linha; a busca, o "Filtrar (n)" com a etapa, o chip e o "N de M"
			  na de baixo. A etapa saiu do cabeçalho.
			*/}
			<BarraDeFiltros
				abas={
					<Abas
						ativa={props.abaAtiva}
						aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDeClientes)}
						abas={abasDosClientes(props.contagem)}
					/>
				}
				dimensoes={dimensoesDosClientes(props)}
				aoTrocar={props.aoTrocarFiltros ?? semTroca}
				busca={{
					placeholder: 'Buscar por nome ou CPF',
					valor: props.busca,
					aoMudar: props.aoBuscar ?? semTroca,
				}}
				total={{
					total: props.total,
					daAba: props.contagem[props.abaAtiva],
					unidade: ['cliente', 'clientes'],
				}}
			/>
			<Painel
				titulo="Carteira"
				subtitulo="Etapa comercial mais recente de cada cliente"
				acao={{ rotulo: 'Interesses', href: '/dwhub/interesses' }}
			>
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
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						{ rotulo: 'CPF', largura: 140 },
						{ rotulo: 'UNIDADE', largura: 220 },
						{ rotulo: 'CORRESPONDENTE', largura: 160 },
						{ rotulo: 'ATUALIZADO', largura: 110, alinhar: 'right' },
						// 220: cabe "Aguardando assinatura" (#93), mais longo que o pen.
						{ rotulo: 'ETAPA', largura: 220 },
						{ rotulo: 'CONTATO', largura: 110 },
					]}
					linhas={props.clientes.map(cliente => ({
						id: cliente.id,
						href: cliente.href,
						celulas: [
							cliente.href ? (
								<Link key="nome" className="dwhub-celula-link" href={cliente.href}>
									{cliente.nome}
								</Link>
							) : (
								cliente.nome
							),
							cliente.cpf,
							cliente.unidade ?? '—',
							cliente.correspondente ?? '—',
							cliente.atualizado,
							<EtapaDaLinha key="etapa" cliente={cliente} />,
							<BotaoWhatsApp key="contato" forma="link" telefone={cliente.telefone} de={cliente.nome} />,
						],
					}))}
				/>
				{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
			</Painel>
		</TelaHub>
	)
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
