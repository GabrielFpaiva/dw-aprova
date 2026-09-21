import { Building2, Handshake } from 'lucide-react'
import { Abas } from '../Abas'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { SITUACAO_NEGOCIACAO, type SituacaoNegociacao } from '../etapas'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

export type AbaNegociacoes = 'ATIVAS' | 'AGUARDANDO_DECISAO' | 'CONCLUIDAS' | 'CANCELADAS'

const ABAS: { id: AbaNegociacoes; rotulo: string }[] = [
	{ id: 'ATIVAS', rotulo: 'Ativas' },
	{ id: 'AGUARDANDO_DECISAO', rotulo: 'Aguardando decisão' },
	{ id: 'CONCLUIDAS', rotulo: 'Concluídas' },
	{ id: 'CANCELADAS', rotulo: 'Canceladas' },
]

export interface NegociacaoNaLista {
	id: string
	cliente: string
	/** Para onde o nome leva (o detalhe, A06). */
	href?: string
	/** "Reserva do Vale · T2 · 704" */
	unidade: string
	corretor: string
	/** "R$ 342.000" */
	valor: string
	atualizado: string
	situacao: SituacaoNegociacao
}

export interface NegociacoesProps {
	iniciais: string
	filtroEmpreendimento: string
	contagem: Record<AbaNegociacoes, number>
	abaAtiva: AbaNegociacoes
	negociacoes: NegociacaoNaLista[]
	aoTrocarAba?: (aba: AbaNegociacoes) => void
}

/** A05 · Admin — negociações (X7RdJC). */
export function Negociacoes(props: NegociacoesProps) {
	return (
		<TelaHub
			navbar={{
				ativa: 'negociacoes',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: { rotulo: 'Iniciar negociação', icone: Handshake },
			}}
		>
			<Cabecalho
				titulo="Negociações"
				subtitulo={`${props.contagem.ATIVAS} ativas · a unidade fica bloqueada até liberação explícita`}
			>
				<Seletor icone={Building2} rotulo={props.filtroEmpreendimento} />
			</Cabecalho>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaNegociacoes)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			>
				<Busca placeholder="Buscar cliente ou unidade" largura={300} />
			</Abas>
			<Painel titulo="Negociações ativas" subtitulo="Etapa comercial e situação da unidade">
				<Tabela
					respiro={12}
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						{ rotulo: 'UNIDADE', largura: 230 },
						{ rotulo: 'CORRETOR', largura: 150 },
						{ rotulo: 'VALOR', largura: 120, alinhar: 'right' },
						{ rotulo: 'ATUALIZADO', largura: 110, alinhar: 'right' },
						{ rotulo: 'ETAPA', largura: 200 },
					]}
					linhas={props.negociacoes.map(n => ({
						id: n.id,
						celulas: [
							n.href ? (
								<a key="cliente" className="dwhub-celula-link" href={n.href}>
									{n.cliente}
								</a>
							) : (
								n.cliente
							),
							n.unidade,
							n.corretor,
							n.valor,
							n.atualizado,
							<Selo key="situacao" tom={SITUACAO_NEGOCIACAO[n.situacao].tom}>
								{SITUACAO_NEGOCIACAO[n.situacao].rotulo}
							</Selo>,
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}
