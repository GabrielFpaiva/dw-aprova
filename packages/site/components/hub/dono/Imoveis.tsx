import { BadgeCheck, Building2, CircleCheck, Funnel, Handshake, Lock } from 'lucide-react'
import { pendente } from '@/lib/hub/pendencias'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinhaComAcao } from '../LinhaComAcao'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

export type SituacaoEmpreendimento = 'PUBLICADO' | 'PRE_LANCAMENTO'

const SITUACAO: Record<SituacaoEmpreendimento, { rotulo: string; tom: TomSelo }> = {
	PUBLICADO: { rotulo: 'Publicado', tom: 'green' },
	PRE_LANCAMENTO: { rotulo: 'Pré-lançamento', tom: 'info' },
}

/** Uma linha do estoque: contagens por `EstadoUnidade`. */
export interface EmpreendimentoNoEstoque {
	id: string
	nome: string
	/** Para onde a capa leva (as unidades, A10). */
	href?: string
	/** A primeira imagem da galeria, assinada; sem ela, a capa é o ícone do prédio. */
	capa?: string | null
	unidades: number
	disponiveis: number
	emNegociacao: number
	reservadas: number
	vendidas: number
	bloqueadas: number
	situacao: SituacaoEmpreendimento
}

export interface UnidadeBloqueada {
	id: string
	/** "Reserva do Vale · T3 · 1201" */
	unidade: string
	motivo: string
	quando: string
}

export interface ImoveisProps {
	iniciais: string
	filtroSituacao: string
	disponiveis: { valor: number; detalhe: string }
	emNegociacao: { valor: number; detalhe: string }
	vendidasNoMes: { valor: number; detalhe: string }
	empreendimentos: EmpreendimentoNoEstoque[]
	bloqueadas: UnidadeBloqueada[]
	aoLiberar?: (id: string) => void
	/** Sem ela (a story), o botão da navbar sai desligado. */
	aoNovoEmpreendimento?: () => void
}

/** A09 · Admin — imóveis (P3K8d). */
export function Imoveis(props: ImoveisProps) {
	const total = props.empreendimentos.reduce((soma, e) => soma + e.unidades, 0)
	return (
		<TelaHub
			navbar={{
				ativa: 'imoveis',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: props.aoNovoEmpreendimento
					? { rotulo: 'Novo empreendimento', icone: Building2, aoClicar: props.aoNovoEmpreendimento }
					: { rotulo: 'Novo empreendimento', icone: Building2, desabilitado: true },
			}}
		>
			<Cabecalho
				titulo="Imóveis"
				subtitulo={`${props.empreendimentos.length} empreendimentos · ${total} unidades · estoque individual por unidade`}
			>
				<Seletor icone={Funnel} rotulo={props.filtroSituacao} aoClicar={pendente('filtros-das-listas')} />
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="UNIDADES DISPONÍVEIS"
					icone={CircleCheck}
					valor={String(props.disponiveis.valor)}
					detalhe={props.disponiveis.detalhe}
				/>
				<Indicador
					rotulo="EM NEGOCIAÇÃO"
					icone={Handshake}
					valor={String(props.emNegociacao.valor)}
					detalhe={props.emNegociacao.detalhe}
				/>
				<Indicador
					rotulo="VENDIDAS NO MÊS"
					icone={BadgeCheck}
					valor={String(props.vendidasNoMes.valor)}
					detalhe={props.vendidasNoMes.detalhe}
				/>
			</div>
			<Painel
				titulo="Empreendimentos"
				subtitulo="Situação das unidades por empreendimento"
				acao={{ rotulo: 'Ver unidades', href: '/dwhub/imoveis/unidades' }}
			>
				<Tabela
					respiro={12}
					colunas={[
						{ rotulo: 'EMPREENDIMENTO', destaque: true },
						{ rotulo: 'UNIDADES', largura: 90, alinhar: 'right' },
						{ rotulo: 'DISPONÍVEIS', largura: 100, alinhar: 'right' },
						{ rotulo: 'EM NEGOCIAÇÃO', largura: 132, alinhar: 'right' },
						{ rotulo: 'RESERVADAS', largura: 110, alinhar: 'right' },
						{ rotulo: 'VENDIDAS', largura: 90, alinhar: 'right' },
						{ rotulo: 'BLOQUEADAS', largura: 110, alinhar: 'right' },
						{ rotulo: 'SITUAÇÃO', largura: 150 },
					]}
					linhas={props.empreendimentos.map(e => ({
						id: e.id,
						celulas: [
							<span key="nome" className="dwhub-empreendimento">
								{e.href ? (
									<a className="dwhub-capa-mini" href={e.href} aria-label={`Abrir ${e.nome}`}>
										<Capa src={e.capa} />
									</a>
								) : (
									<span className="dwhub-capa-mini">
										<Capa src={e.capa} />
									</span>
								)}
								{e.nome}
							</span>,
							String(e.unidades),
							String(e.disponiveis),
							String(e.emNegociacao),
							String(e.reservadas),
							String(e.vendidas),
							String(e.bloqueadas),
							<Selo key="situacao" tom={SITUACAO[e.situacao].tom}>
								{SITUACAO[e.situacao].rotulo}
							</Selo>,
						],
					}))}
				/>
			</Painel>
			<Painel
				titulo="Unidades bloqueadas"
				subtitulo="Fora do estoque por decisão do Dono"
				acao={{ rotulo: 'Gerenciar', href: '/dwhub/imoveis/unidades' }}
				compacto
			>
				{props.bloqueadas.map(b => (
					<LinhaComAcao
						key={b.id}
						icone={Lock}
						tom="danger"
						titulo={b.unidade}
						detalhe={b.motivo}
						quando={b.quando}
						acao={{ rotulo: 'Desbloquear', aoClicar: () => props.aoLiberar?.(b.id) }}
					/>
				))}
			</Painel>
		</TelaHub>
	)
}

function Capa({ src }: { src?: string | null }) {
	return src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <Building2 size={18} />
}
