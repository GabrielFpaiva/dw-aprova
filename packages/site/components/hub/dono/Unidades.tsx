import { Building2, EyeOff, Pencil, Plus } from 'lucide-react'
import { pendente } from '@/lib/hub/pendencias'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { Busca } from '../Busca'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { AREAS_DO_CORRETOR } from '../Navbar'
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
	aoTrocarAba?: (aba: 'TODAS' | EstadoUnidade) => void
	aoAgir?: (id: string, acao: 'BLOQUEAR' | 'LIBERAR' | 'HISTORICO') => void
	aoOcultarDoApp?: () => void
	aoEditar?: () => void
	/**
	 * O corretor, que abre esta tela pelo "Ver detalhes" da B10: lê o estoque e não mexe nele
	 * (`UnidadesDoEmpreendimento` o admite; bloquear, liberar, editar e publicar o recusam). Some
	 * tudo o que escreve, e o menu é o dele.
	 */
	consulta?: boolean
}

/** A10 · Admin — unidades do empreendimento (E7L41C). */
export function Unidades(props: UnidadesProps) {
	const { empreendimento } = props
	return (
		<TelaHub
			navbar={{
				ativa: 'imoveis',
				iniciais: props.iniciais,
				temNotificacao: true,
				...(props.consulta
					? { areas: AREAS_DO_CORRETOR }
					: { acao: { rotulo: 'Nova unidade', icone: Plus, aoClicar: pendente('cadastrar-unidade') } }),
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
						<Botao variante="secundario" icone={EyeOff} aoClicar={props.aoOcultarDoApp}>
							Ocultar do app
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
				<Busca placeholder="Buscar bloco ou número" largura={300} />
			</Abas>
			<Painel titulo="Unidades" subtitulo="Estoque individual · bloco, número, planta e valor">
				<Tabela
					respiro={12}
					colunas={[
						{ rotulo: 'UNIDADE', destaque: true },
						{ rotulo: 'ANDAR', largura: 80, alinhar: 'right' },
						{ rotulo: 'QUARTOS', largura: 90, alinhar: 'right' },
						{ rotulo: 'METRAGEM', largura: 100, alinhar: 'right' },
						{ rotulo: 'VALOR', largura: 120, alinhar: 'right' },
						{ rotulo: 'SITUAÇÃO', largura: 170 },
						{ rotulo: 'AÇÕES', largura: 170 },
					]}
					linhas={props.unidades.map(u => ({
						id: u.id,
						celulas: [
							u.nome,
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
									<button
										type="button"
										className="dwhub-link"
										data-slot="link"
										data-tom="danger"
										onClick={() => props.aoAgir?.(u.id, 'BLOQUEAR')}
									>
										Bloquear
									</button>
								) : null}
								{u.acao === 'LIBERAR' && !props.consulta ? (
									<button
										type="button"
										className="dwhub-link"
										data-slot="link"
										onClick={() => props.aoAgir?.(u.id, 'LIBERAR')}
									>
										Desbloquear
									</button>
								) : null}
							</span>,
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}
