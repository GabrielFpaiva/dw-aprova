import Link from 'next/link'
import type { ReactNode } from 'react'
import { ETAPA_DO_FINANCEIRO, ETAPAS_DO_FINANCEIRO, type EtapaDoFinanceiro } from '@/lib/hub/financeiro'
import { Abas } from '../Abas'
import { Cabecalho } from '../Cabecalho'
import { LinkDeAcao } from '../LinkDeAcao'
import type { NavbarProps } from '../Navbar'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

export type AbaDoFinanceiro = 'EM_ABERTO' | EtapaDoFinanceiro

/** "Em aberto" é a fila sem filtro; as outras, uma por etapa, com o nome do selo. */
export const ABAS_DA_FILA: { id: AbaDoFinanceiro; rotulo: string }[] = [
	{ id: 'EM_ABERTO', rotulo: 'Em aberto' },
	...ETAPAS_DO_FINANCEIRO.map(etapa => ({ id: etapa, rotulo: ETAPA_DO_FINANCEIRO[etapa].rotulo })),
]

export interface VendaNaFila {
	id: string
	cliente: string
	/** Para onde o nome leva (a A06, para o Gerente); o financeiro não abre a negociação. */
	href?: string
	/** "Reserva do Vale · T2 · 704" */
	unidade: string
	corretor: string
	/** O que já foi registrado de valor: "Nota R$ 4.500"; "—" antes da nota. */
	valor: string
	/** "há 3 d", desde a última etapa registrada. */
	desde: string
	etapa: { rotulo: string; tom: TomSelo }
	/** O registro da próxima etapa; sem ele (encerrado), a célula fica vazia. */
	acao?: { rotulo: string; aoClicar: () => void; carregando?: boolean }
}

export interface FilaDoFinanceiroProps {
	iniciais: string
	navbar: Pick<NavbarProps, 'areas' | 'ativa' | 'perfilHref' | 'perfilRotulo'>
	contagem: Record<AbaDoFinanceiro, number>
	abaAtiva: AbaDoFinanceiro
	aoTrocarAba?: (aba: AbaDoFinanceiro) => void
	vendas: VendaNaFila[]
	/** A lista chega cortada (100 linhas): quantas ficaram de fora da aba, para a tela avisar. */
	deFora?: number
	/** Os diálogos e os avisos, por cima da tela. */
	sobreposicao?: ReactNode
}

/**
 * A fila do financeiro (task 69): as vendas conformes, do pagamento da prefeitura ao encerramento, para
 * quem registra — o financeiro (é a raiz do Hub dele) e o Gerente (pelo menu do avatar). O pen não
 * desenha a tela (fica para a task 36): é a casca das listas do Hub (A07), com abas por etapa e a
 * ação da próxima etapa na linha.
 */
export function FilaDoFinanceiro(props: FilaDoFinanceiroProps) {
	return (
		<TelaHub navbar={{ ...props.navbar, iniciais: props.iniciais }}>
			<Cabecalho
				titulo="Financeiro"
				subtitulo={`${props.contagem.EM_ABERTO} ${props.contagem.EM_ABERTO === 1 ? 'venda em aberto' : 'vendas em aberto'} · da conformidade ao encerramento`}
			/>
			<Abas
				gap={16}
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDoFinanceiro)}
				abas={ABAS_DA_FILA.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			/>
			<Painel
				titulo="Vendas"
				subtitulo={
					props.deFora
						? `Mostrando as primeiras ${props.vendas.length}; ${props.deFora} ficaram de fora desta aba`
						: props.abaAtiva === 'ENCERRADO'
							? 'Da mais recente para a mais antiga'
							: 'Da que espera há mais tempo para a mais recente'
				}
			>
				<Tabela
					respiro={12}
					vazio={
						props.abaAtiva === 'EM_ABERTO'
							? 'Nenhuma venda esperando o financeiro.'
							: 'Nenhuma venda nesta etapa.'
					}
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						{ rotulo: 'UNIDADE', largura: 210 },
						{ rotulo: 'CORRETOR', largura: 150 },
						{ rotulo: 'VALOR', largura: 150 },
						{ rotulo: 'DESDE', largura: 90, alinhar: 'right' },
						{ rotulo: 'ETAPA', largura: 190 },
						{ rotulo: 'PRÓXIMO PASSO', largura: 250 },
					]}
					linhas={props.vendas.map(v => ({
						id: v.id,
						href: v.href,
						celulas: [
							v.href ? (
								<Link key="cliente" className="dwhub-celula-link" href={v.href}>
									{v.cliente}
								</Link>
							) : (
								v.cliente
							),
							v.unidade,
							v.corretor,
							v.valor,
							v.desde,
							<Selo key="etapa" tom={v.etapa.tom}>
								{v.etapa.rotulo}
							</Selo>,
							v.acao ? (
								<LinkDeAcao key="acao" aoClicar={v.acao.aoClicar} carregando={v.acao.carregando}>
									{v.acao.rotulo}
								</LinkDeAcao>
							) : (
								'—'
							),
						],
					}))}
				/>
			</Painel>
			{props.sobreposicao}
		</TelaHub>
	)
}
