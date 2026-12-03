import { Banknote, Building2, CircleCheck, EyeOff, Funnel, Plus } from 'lucide-react'
import Link from 'next/link'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import { AREAS_DO_GERENTE } from '../Navbar'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'

export type SituacaoEmpreendimento = 'PUBLICADO' | 'PRE_LANCAMENTO'

const SITUACAO: Record<SituacaoEmpreendimento, { rotulo: string; tom: TomSelo }> = {
	PUBLICADO: { rotulo: 'Publicado', tom: 'green' },
	PRE_LANCAMENTO: { rotulo: 'Pré-lançamento', tom: 'info' },
}

/** O seletor "Todas as situações" (task 20): a de publicação, a mesma coluna SITUAÇÃO da tabela. */
const SITUACOES = comTodos(
	'Todas as situações',
	(Object.keys(SITUACAO) as SituacaoEmpreendimento[]).map(id => ({ id, rotulo: SITUACAO[id].rotulo })),
)

/**
 * Uma linha do estoque. Task 93 (reunião de 08/10): ninguém cadastra unidade, então a linha é o
 * empreendimento com o valor do prédio, e não as contagens por estado de unidade.
 */
export interface EmpreendimentoNoEstoque {
	id: string
	nome: string
	/** Para onde a capa leva (a edição do empreendimento). */
	href?: string
	/** A primeira imagem da galeria, assinada; sem ela, a capa é o ícone do prédio. */
	capa?: string | null
	/** "R$ 281.000", ou "Valor a informar". */
	valor: string
	situacao: SituacaoEmpreendimento
}

export interface ImoveisProps {
	iniciais: string
	/** A situação escolhida no seletor; null é todas. Recorta só a tabela de empreendimentos. */
	situacao?: SituacaoEmpreendimento | null
	aoFiltrarSituacao?: (situacao: SituacaoEmpreendimento | null) => void
	publicados: { valor: number; detalhe: string }
	preLancamento: { valor: number; detalhe: string }
	/** Sem o valor do prédio, a venda não assina (task 93): o número que o Gerente tem de zerar. */
	semValor: { valor: number; detalhe: string }
	empreendimentos: EmpreendimentoNoEstoque[]
	aoEditar?: (id: string) => void
	/** Publica ou oculta no app, conforme a situação da linha (a mesma rota da antiga A10). */
	aoAlternarPublicacao?: (id: string) => void
	/** O empreendimento sendo publicado ou ocultado agora: o link dele gira. */
	publicando?: string | null
	/** Sem ela (a story), o botão da navbar sai desligado. */
	aoNovoEmpreendimento?: () => void
}

/** A09 · Admin — imóveis (P3K8d). */
export function Imoveis(props: ImoveisProps) {
	return (
		<TelaHub
			navbar={{
				ativa: 'imoveis',
				areas: AREAS_DO_GERENTE,
				iniciais: props.iniciais,
				acao: props.aoNovoEmpreendimento
					? {
							rotulo: 'Novo empreendimento',
							icone: Building2,
							iconeNoCelular: Plus,
							aoClicar: props.aoNovoEmpreendimento,
						}
					: { rotulo: 'Novo empreendimento', icone: Building2, iconeNoCelular: Plus, desabilitado: true },
			}}
		>
			<Cabecalho
				titulo="Imóveis"
				subtitulo={`${props.empreendimentos.length} ${props.empreendimentos.length === 1 ? 'empreendimento' : 'empreendimentos'} · o cliente escolhe o andar, o valor é o do prédio`}
			>
				<Seletor
					icone={Funnel}
					nome="Filtrar por situação"
					rotulo={rotuloDoFiltro(SITUACOES, props.situacao ?? null, 'Todas as situações')}
					opcoes={SITUACOES}
					// ligado com a situação escolhida (125-A, D-5)
					ativo={!!props.situacao}
					aoEscolher={id => props.aoFiltrarSituacao?.((id || null) as SituacaoEmpreendimento | null)}
				/>
			</Cabecalho>
			<div className="dwhub-indicadores dwhub-indicadores-retangulares">
				<Indicador
					rotulo="PUBLICADOS"
					tom="green"
					icone={CircleCheck}
					valor={String(props.publicados.valor)}
					detalhe={props.publicados.detalhe}
				/>
				<Indicador
					rotulo="PRÉ-LANÇAMENTO"
					tom="info"
					icone={EyeOff}
					valor={String(props.preLancamento.valor)}
					detalhe={props.preLancamento.detalhe}
				/>
				<Indicador
					rotulo="SEM VALOR INFORMADO"
					tom="warn"
					icone={Banknote}
					valor={String(props.semValor.valor)}
					detalhe={props.semValor.detalhe}
				/>
			</div>
			<Painel titulo="Empreendimentos" subtitulo="O valor do prédio e a situação no app">
				{props.empreendimentos.length === 0 ? (
					<p className="dwhub-estado">
						{props.situacao
							? `Nenhum empreendimento em "${SITUACAO[props.situacao].rotulo}".`
							: 'Nenhum empreendimento cadastrado ainda.'}
					</p>
				) : (
					<div className="dwhub-cartoes dwhub-cartoes-quatro">
						{props.empreendimentos.map(e => (
							<article key={e.id} className="dwhub-cartao-unidade" aria-label={e.nome}>
								{e.href ? (
									<Link className="dwhub-cartao-planta" href={e.href} aria-label={`Abrir ${e.nome}`}>
										<Capa src={e.capa} />
									</Link>
								) : (
									<div className="dwhub-cartao-planta">
										<Capa src={e.capa} />
									</div>
								)}
								<div className="dwhub-cartao-conteudo">
									<div className="dwhub-cartao-topo">
										<strong>{e.nome}</strong>
										<Selo tom={SITUACAO[e.situacao].tom}>{SITUACAO[e.situacao].rotulo}</Selo>
									</div>
									<div className="dwhub-cartao-rodape">
										<span>{e.valor}</span>
									</div>
									<span className="dwhub-acoes-linha">
										{props.aoEditar ? (
											<LinkDeAcao aoClicar={() => props.aoEditar?.(e.id)}>Editar</LinkDeAcao>
										) : null}
										{props.aoAlternarPublicacao ? (
											<LinkDeAcao
												carregando={props.publicando === e.id}
												aoClicar={() => props.aoAlternarPublicacao?.(e.id)}
											>
												{e.situacao === 'PUBLICADO' ? 'Ocultar do app' : 'Publicar no app'}
											</LinkDeAcao>
										) : null}
									</span>
								</div>
							</article>
						))}
					</div>
				)}
			</Painel>
		</TelaHub>
	)
}

function Capa({ src }: { src?: string | null }) {
	return src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <Building2 size={18} />
}
