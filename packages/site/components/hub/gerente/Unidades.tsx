import { Building2, Eye, EyeOff, Pencil, Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import type { ReactNode } from 'react'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { Busca } from '../Busca'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { LinkDeAcao } from '../LinkDeAcao'
import { AREAS_DO_CORRETOR, AREAS_DO_GERENTE } from '../Navbar'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

/** `EstadoUnidade` (packages/api/src/estoque). */
export type EstadoUnidade = 'DISPONIVEL' | 'EM_NEGOCIACAO' | 'RESERVADA' | 'VENDIDA' | 'BLOQUEADA'

const ESTADO: Record<EstadoUnidade, { rotulo: string; aba: string; tom: TomSelo }> = {
	DISPONIVEL: { rotulo: 'Disponível', aba: 'Disponível', tom: 'green' },
	EM_NEGOCIACAO: { rotulo: 'Em negociação', aba: 'Em negociação', tom: 'warn' },
	RESERVADA: { rotulo: 'Reservada', aba: 'Reservada', tom: 'info' },
	VENDIDA: { rotulo: 'Vendida', aba: 'Vendida', tom: 'neutro' },
	BLOQUEADA: { rotulo: 'Bloqueada', aba: 'Bloqueada', tom: 'danger' },
}

export interface UnidadeNoEstoque {
	id: string
	/** "T2 · 704" */
	nome: string
	/** "7º" */
	andar: string
	quartos: number
	/** "78 m²" */
	metragem: string
	/** "R$ 342.000" */
	valor: string
	estado: EstadoUnidade
	/** O que a API diz que esta unidade admite agora; a tela não decide sozinha. */
	acao: 'BLOQUEAR' | 'LIBERAR' | null
}

export interface UnidadesProps {
	iniciais: string
	empreendimento: { nome: string; dados: string; publicado: boolean }
	contagem: Record<'TODAS' | EstadoUnidade, number>
	abaAtiva: 'TODAS' | EstadoUnidade
	unidades: UnidadeNoEstoque[]
	/** "Buscar bloco ou número" (task 20): local — as unidades de um empreendimento vêm inteiras. */
	busca?: string
	aoBuscar?: (texto: string) => void
	aoTrocarAba?: (aba: 'TODAS' | EstadoUnidade) => void
	aoAgir?: (id: string, acao: 'BLOQUEAR' | 'LIBERAR' | 'HISTORICO') => void
	/** Publica ou oculta o empreendimento no app, conforme `empreendimento.publicado`. */
	aoAlternarPublicacao?: () => void
	/** A ação em andamento (`publicacao`, `"<id>:BLOQUEAR"`…): o controle dela gira. */
	ocupada?: string | null
	aoEditar?: () => void
	/**
	 * O corretor, que abre esta tela pelo "Ver detalhes" da B10: lê o estoque e não mexe nele
	 * (`UnidadesDoEmpreendimento` o admite; bloquear, liberar, editar e publicar o recusam). Some
	 * tudo o que escreve, e o menu é o dele.
	 */
	consulta?: boolean
	/** Sem ela (a story), o botão da navbar sai desligado. */
	aoNovaUnidade?: () => void
	/** Com ela, o nome da unidade vira o link da edição. */
	aoEditarUnidade?: (id: string) => void
	/** O diálogo aberto por cima da tela (o motivo do bloqueio). */
	sobreposicao?: ReactNode
}

/** A10 · Admin — unidades do empreendimento (E7L41C). */
export function Unidades(props: UnidadesProps) {
	const { empreendimento } = props
	return (
		<TelaHub
			navbar={{
				ativa: 'imoveis',
				iniciais: props.iniciais,
				...(props.consulta
					? { areas: AREAS_DO_CORRETOR }
					: {
							areas: AREAS_DO_GERENTE,
							acao: props.aoNovaUnidade
								? { rotulo: 'Nova unidade', icone: Plus, aoClicar: props.aoNovaUnidade }
								: { rotulo: 'Nova unidade', icone: Plus, desabilitado: true },
						}),
			}}
		>
			<CabecalhoEntidade
				icone={Building2}
				nome={empreendimento.nome}
				dados={empreendimento.dados}
				selo={
					empreendimento.publicado ? (
						<Selo tom="green">Publicado</Selo>
					) : (
						<Selo tom="info">Pré-lançamento</Selo>
					)
				}
			>
				{props.consulta ? null : (
					<>
						{/* O botão é do empreendimento (Cabeçalho do empreendimento, no pen): a API não publica unidade. */}
						<Botao
							variante="secundario"
							icone={empreendimento.publicado ? EyeOff : Eye}
							carregando={props.ocupada === 'publicacao'}
							aoClicar={props.aoAlternarPublicacao}
						>
							{empreendimento.publicado ? 'Ocultar do app' : 'Publicar no app'}
						</Botao>
						<Botao variante="primario" icone={Pencil} aoClicar={props.aoEditar}>
							Editar
						</Botao>
					</>
				)}
			</CabecalhoEntidade>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as 'TODAS' | EstadoUnidade)}
				abas={[
					{ id: 'TODAS', rotulo: 'Todas', contagem: props.contagem.TODAS },
					...(Object.keys(ESTADO) as EstadoUnidade[]).map(estado => ({
						id: estado,
						rotulo: ESTADO[estado].aba,
						contagem: props.contagem[estado],
					})),
				]}
			>
				<Busca
					placeholder="Buscar bloco ou número"
					largura={300}
					valor={props.busca}
					aoMudar={texto => props.aoBuscar?.(texto)}
				/>
			</Abas>
			<Painel titulo="Unidades" subtitulo="Estoque individual · bloco, número, planta e valor">
				<Tabela
					respiro={12}
					vazio={
						props.busca?.trim()
							? 'Nenhuma unidade com esse bloco ou número.'
							: props.abaAtiva === 'TODAS'
								? 'Nenhuma unidade cadastrada neste empreendimento.'
								: 'Nenhuma unidade nesta situação.'
					}
					colunas={[
						{ rotulo: 'UNIDADE', destaque: true },
						{ rotulo: 'ANDAR', largura: 80, alinhar: 'right' },
						{ rotulo: 'QUARTOS', largura: 90, alinhar: 'right' },
						{ rotulo: 'METRAGEM', largura: 100, alinhar: 'right' },
						{ rotulo: 'VALOR', largura: 120, alinhar: 'right' },
						{ rotulo: 'SITUAÇÃO', largura: 170 },
						{ rotulo: 'AÇÕES', largura: 170, acoes: true },
					]}
					linhas={props.unidades.map(u => ({
						id: u.id,
						celulas: [
							props.aoEditarUnidade ? (
								<button
									key="nome"
									type="button"
									className="dwhub-link"
									data-slot="link"
									aria-label={`Editar unidade ${u.nome}`}
									onClick={() => props.aoEditarUnidade?.(u.id)}
								>
									{u.nome}
								</button>
							) : (
								u.nome
							),
							u.andar,
							String(u.quartos),
							u.metragem,
							u.valor,
							<Selo key="estado" tom={ESTADO[u.estado].tom}>
								{ESTADO[u.estado].rotulo}
							</Selo>,
							<span key="acoes" className="dwhub-acoes-linha">
								<button
									type="button"
									className="dwhub-link"
									data-slot="link"
									onClick={() => props.aoAgir?.(u.id, 'HISTORICO')}
								>
									Histórico
								</button>
								{u.acao === 'BLOQUEAR' && !props.consulta ? (
									<LinkDeAcao
										tom="danger"
										carregando={props.ocupada === `${u.id}:BLOQUEAR`}
										aoClicar={() => props.aoAgir?.(u.id, 'BLOQUEAR')}
									>
										Bloquear
									</LinkDeAcao>
								) : null}
								{u.acao === 'LIBERAR' && !props.consulta ? (
									<LinkDeAcao
										carregando={props.ocupada === `${u.id}:LIBERAR`}
										aoClicar={() => props.aoAgir?.(u.id, 'LIBERAR')}
									>
										Desbloquear
									</LinkDeAcao>
								) : null}
							</span>,
						],
					}))}
				/>
			</Painel>
			<AnimatePresence>{props.sobreposicao}</AnimatePresence>
		</TelaHub>
	)
}
