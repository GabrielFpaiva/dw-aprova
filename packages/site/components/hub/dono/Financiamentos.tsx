import { BadgeCheck, Calculator, FolderOpen, TriangleAlert, Users } from 'lucide-react'
import Link from 'next/link'
import { pendente } from '@/lib/hub/pendencias'
import { Abas } from '../Abas'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { ETAPA_BANCARIA, type EtapaBancaria } from '../etapas'
import { Indicador } from '../Indicador'
import type { NavbarProps } from '../Navbar'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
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

const ABAS: { id: AbaFinanciamentos; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'DOCUMENTOS', rotulo: 'Documentos' },
	{ id: 'SIMULACAO', rotulo: 'Simulação' },
	{ id: 'ASSINATURA', rotulo: 'Aguardando assinatura' },
	{ id: 'ENVIADO', rotulo: 'Enviado' },
	{ id: 'EM_ANALISE', rotulo: 'Em análise' },
	{ id: 'INCONFORME', rotulo: 'Não está em conformidade' },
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
}

export interface FinanciamentosProps {
	iniciais: string
	filtroCorrespondente: string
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
}

/** A07 · Admin — financiamentos (s1u8HC). */
export function Financiamentos(props: FinanciamentosProps) {
	return (
		<TelaHub
			navbar={{
				ativa: 'financiamentos',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: {
					rotulo: 'Nova simulação',
					icone: Calculator,
					aoClicar: pendente('nova-simulacao-pela-lista'),
				},
				...props.navbarDoPapel,
			}}
		>
			<Cabecalho
				titulo="Financiamentos"
				subtitulo={`${props.ativos.valor} processos ativos · troca de arquivos com o banco acontece fora do Hub`}
			>
				<Seletor
					icone={Users}
					rotulo={props.filtroCorrespondente}
					aoClicar={pendente('filtros-das-listas')}
				/>
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="PROCESSOS ATIVOS"
					icone={FolderOpen}
					valor={String(props.ativos.valor)}
					detalhe={props.ativos.detalhe}
				/>
				<Indicador
					rotulo="NÃO ESTÃO EM CONFORMIDADE"
					icone={TriangleAlert}
					valor={String(props.pendencias.valor)}
					detalhe={props.pendencias.detalhe}
				/>
				<Indicador
					rotulo="EM CONFORMIDADE NO MÊS"
					icone={BadgeCheck}
					valor={String(props.aprovadosNoMes.valor)}
					detalhe={props.aprovadosNoMes.detalhe}
				/>
			</div>
			<Abas
				gap={16}
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaFinanciamentos)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			>
				<Busca placeholder="Buscar cliente ou protocolo" largura={250} />
			</Abas>
			<Painel titulo="Processos" subtitulo="Situação bancária de cada cliente">
				<Tabela
					respiro={12}
					vazio={
						props.abaAtiva === 'TODOS'
							? 'Nenhum processo de financiamento aberto.'
							: 'Nenhum processo nesta etapa.'
					}
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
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
							p.unidade,
							p.correspondente,
							p.protocolo ?? '—',
							p.paradoHa,
							<Selo key="etapa" tom={ETAPA_BANCARIA[p.etapa].tom}>
								{ETAPA_BANCARIA[p.etapa].rotulo}
							</Selo>,
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}
