import { BadgeCheck, FolderOpen, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { Abas } from '../Abas'
import { BarraDeFiltros } from '../BarraDeFiltros'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { ETAPA_BANCARIA, type EtapaBancaria, etapaBancaria } from '../etapas'
import { Indicador } from '../Indicador'
import type { NavbarProps } from '../Navbar'
import { Paginacao, type PaginacaoProps } from '../Paginacao'
import { Painel } from '../Painel'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

export type AbaFinanciamentos =
	| 'TODOS'
	| 'DOCUMENTOS'
	| 'SIMULACAO'
	| 'ENVIADO'
	| 'ASSINATURA'
	| 'EM_ANALISE'
	| 'INCONFORME'

/** Cada aba com o nome do selo das linhas que ela filtra (`ETAPA_BANCARIA`). */
const ABAS: { id: AbaFinanciamentos; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'DOCUMENTOS', rotulo: ETAPA_BANCARIA.DOCUMENTOS_RECEBIDOS.rotulo },
	{ id: 'SIMULACAO', rotulo: ETAPA_BANCARIA.SIMULACAO.rotulo },
	{ id: 'ASSINATURA', rotulo: ETAPA_BANCARIA.AGUARDANDO_ASSINATURA.rotulo },
	{ id: 'ENVIADO', rotulo: ETAPA_BANCARIA.DOCUMENTACAO_ENVIADA.rotulo },
	{ id: 'EM_ANALISE', rotulo: ETAPA_BANCARIA.EM_ANALISE.rotulo },
	{ id: 'INCONFORME', rotulo: ETAPA_BANCARIA.INCONFORME.rotulo },
]

export interface ProcessoNaFila {
	id: string
	cliente: string
	/** Para onde o nome leva (o detalhe, A08). */
	href?: string
	unidade: string
	correspondente: string
	/** null enquanto a Caixa não deu protocolo: vira travessão. */
	protocolo: string | null
	/** "11 d" */
	paradoHa: string
	etapa: EtapaBancaria
	/**
	 * Task 92: o WhatsApp do cliente, só dígitos; `null` sem telefone. Ausente (a API de antes), a coluna
	 * CONTATO nem aparece, e a A07 fica como no pen.
	 */
	whatsapp?: string | null
}

export interface FinanciamentosProps {
	/** Task 42: a paginação abaixo da lista (C · Paginação); só aparece com mais de uma página. */
	paginacao?: PaginacaoProps
	iniciais: string
	ativos: { valor: number; detalhe: string }
	pendencias: { valor: number; detalhe: string }
	aprovadosNoMes: { valor: number; detalhe: string }
	contagem: Record<AbaFinanciamentos, number>
	abaAtiva: AbaFinanciamentos
	processos: ProcessoNaFila[]
	/**
	 * O que a navbar muda quando quem abre não é o administrador: o correspondente vê a mesma
	 * tela, recortada nos processos dele, com o menu reduzido (C01–C07).
	 */
	navbarDoPapel?: Partial<Pick<NavbarProps, 'areas' | 'perfilHref' | 'perfilRotulo' | 'acao'>>
	aoTrocarAba?: (aba: AbaFinanciamentos) => void
	/**
	 * "Buscar cliente ou protocolo" (task 20), que vai à API. O seletor "Todos os correspondentes" do
	 * pen não voltou: a fila é só do correspondente, recortada nos processos dele, e não há outro
	 * correspondente para escolher.
	 */
	busca?: string
	aoBuscar?: (texto: string) => void
	/** A `trocar` da barra: sem dimensões, só o "Limpar tudo" a chama, com `busca: null` (a URL perde a busca na hora). */
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	/** O `pagina.total` da leitura, para o "N de M" (M é a contagem da aba ativa); indefinido enquanto a lista relê. */
	total?: number
}

/** A07 · Admin — financiamentos (s1u8HC). */
export function Financiamentos(props: FinanciamentosProps) {
	// a API da task 92 manda o campo em toda linha (nulo sem telefone); a de antes, em nenhuma
	const comContato = props.processos.some(p => p.whatsapp !== undefined)
	return (
		<TelaHub
			navbar={{
				ativa: 'financiamentos',
				iniciais: props.iniciais,
				...props.navbarDoPapel,
			}}
		>
			<Cabecalho
				titulo="Financiamentos"
				subtitulo={`${props.ativos.valor} processos ativos · troca de arquivos com o banco acontece fora do Hub`}
			/>
			<div className="dwhub-indicadores dwhub-indicadores-retangulares">
				<Indicador
					rotulo="PROCESSOS ATIVOS"
					tom="info"
					icone={FolderOpen}
					valor={String(props.ativos.valor)}
					detalhe={props.ativos.detalhe}
				/>
				<Indicador
					rotulo="NÃO ESTÃO EM CONFORMIDADE"
					tom="warn"
					icone={TriangleAlert}
					valor={String(props.pendencias.valor)}
					detalhe={props.pendencias.detalhe}
				/>
				<Indicador
					rotulo="EM CONFORMIDADE NO MÊS"
					tom="green"
					icone={BadgeCheck}
					valor={String(props.aprovadosNoMes.valor)}
					detalhe={props.aprovadosNoMes.detalhe}
				/>
			</div>
			{/*
			  A barra de filtros (125-A, C-2) sem dimensões: o recorte da A07 são as abas; ficam a busca e o "N de M".
			*/}
			<BarraDeFiltros
				abas={
					<Abas
						gap={16}
						ativa={props.abaAtiva}
						aoTrocar={aba => props.aoTrocarAba?.(aba as AbaFinanciamentos)}
						abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
					/>
				}
				dimensoes={[]}
				aoTrocar={props.aoTrocarFiltros ?? (() => {})}
				busca={{
					placeholder: 'Buscar cliente ou protocolo',
					valor: props.busca ?? '',
					aoMudar: props.aoBuscar ?? (() => {}),
				}}
				total={{
					total: props.total,
					daAba: props.contagem[props.abaAtiva],
					unidade: ['processo', 'processos'],
				}}
			/>
			<Painel titulo="Processos" subtitulo="Situação bancária de cada cliente">
				<Tabela
					respiro={12}
					vazio={
						props.busca?.trim()
							? 'Nenhum processo com esse cliente ou protocolo.'
							: props.abaAtiva === 'TODOS'
								? 'Nenhum processo de financiamento aberto.'
								: 'Nenhum processo nesta etapa.'
					}
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						...(comContato ? [{ rotulo: 'CONTATO', largura: 120 }] : []),
						{ rotulo: 'UNIDADE', largura: 210 },
						{ rotulo: 'CORRESPONDENTE', largura: 150 },
						{ rotulo: 'PROTOCOLO', largura: 130 },
						// 120: o título numa linha só. 220: cabe "Aguardando assinatura" (#93), mais longo que o pen.
						{ rotulo: 'PARADO HÁ', largura: 120, alinhar: 'right' },
						{ rotulo: 'ETAPA BANCÁRIA', largura: 220 },
					]}
					linhas={props.processos.map(p => ({
						id: p.id,
						href: p.href,
						celulas: [
							p.href ? (
								<Link key="cliente" className="dwhub-celula-link" href={p.href}>
									{p.cliente}
								</Link>
							) : (
								p.cliente
							),
							...(comContato
								? [<BotaoWhatsApp key="contato" forma="link" telefone={p.whatsapp ?? null} de={p.cliente} />]
								: []),
							p.unidade,
							p.correspondente,
							p.protocolo ?? '—',
							p.paradoHa,
							<Selo key="etapa" tom={etapaBancaria(p.etapa).tom}>
								{etapaBancaria(p.etapa).rotulo}
							</Selo>,
						],
					}))}
				/>
				{props.paginacao ? <Paginacao {...props.paginacao} /> : null}
			</Painel>
		</TelaHub>
	)
}
