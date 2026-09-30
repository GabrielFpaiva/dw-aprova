import { Building2, Scan } from 'lucide-react'
import { Abas } from '../Abas'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { LinkDeAcao } from '../LinkDeAcao'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

export type EstadoDaUnidade = 'DISPONIVEL' | 'EM_NEGOCIACAO' | 'RESERVADA' | 'VENDIDA' | 'BLOQUEADA'

const ESTADO: Record<EstadoDaUnidade, { rotulo: string; tom: TomSelo }> = {
	DISPONIVEL: { rotulo: 'Disponível', tom: 'green' },
	EM_NEGOCIACAO: { rotulo: 'Em negociação', tom: 'warn' },
	RESERVADA: { rotulo: 'Reservada', tom: 'info' },
	VENDIDA: { rotulo: 'Vendida', tom: 'neutro' },
	BLOQUEADA: { rotulo: 'Bloqueada', tom: 'danger' },
}

export type AbaDeImoveis = 'DISPONIVEL' | 'EM_NEGOCIACAO' | 'RESERVADA' | 'VENDIDA'

const ABAS: { id: AbaDeImoveis; rotulo: string }[] = [
	{ id: 'DISPONIVEL', rotulo: 'Disponíveis' },
	{ id: 'EM_NEGOCIACAO', rotulo: 'Em negociação' },
	{ id: 'RESERVADA', rotulo: 'Reservadas' },
	{ id: 'VENDIDA', rotulo: 'Vendidas' },
]

export interface UnidadeNoEstoque {
	id: string
	/** "T2 · 411" */
	unidade: string
	/** "4º andar · 3 quartos · 76 m²" */
	detalhe: string
	/** "R$ 334.000" */
	valor: string
	estado: EstadoDaUnidade
	/**
	 * O que o cartão oferece: "Ver detalhes" na consulta; com um cliente escolhido (`?cliente=`),
	 * "Registrar interesse" ou "Iniciar negociação" na unidade disponível, e `null` nas outras.
	 */
	acao: string | null
}

export interface ImoveisDoCorretorProps {
	iniciais: string
	/** "123 unidades disponíveis · consulta apenas, o estoque é do administrador" */
	subtitulo: string
	empreendimento: string
	/** Os empreendimentos para trocar no seletor; sem eles, o seletor só mostra o atual. */
	empreendimentos?: readonly { id: string; rotulo: string }[]
	aoTrocarEmpreendimento?: (id: string) => void
	/** A capa do empreendimento escolhido, assinada. Sem ela, a faixa não aparece. */
	capa?: string | null
	abaAtiva: AbaDeImoveis
	contagem: Record<AbaDeImoveis, number>
	busca: string
	unidades: UnidadeNoEstoque[]
	aoTrocarAba?: (aba: AbaDeImoveis) => void
	aoBuscar?: (texto: string) => void
	aoAgir?: (unidadeId: string) => void
	/** A unidade sendo aberta ou registrada agora: o link dela gira até a próxima tela. */
	agindo?: string | null
	/** O verde da navbar: abre o diálogo que escolhe o cliente e leva à B07 (`useNegociacaoPeloEstoque`). */
	aoIniciarNegociacao: () => void
}

/** B10 · Corretor — imóveis (wcGVg). Só consulta: quem mexe no estoque é o administrador. */
export function ImoveisDoCorretor(props: ImoveisDoCorretorProps) {
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'imoveis',
				iniciais: props.iniciais,
				acao: {
					rotulo: 'Iniciar negociação',
					icone: Building2,
					aoClicar: props.aoIniciarNegociacao,
				},
			}}
		>
			<Cabecalho titulo="Imóveis" subtitulo={props.subtitulo}>
				<Seletor
					icone={Building2}
					rotulo={props.empreendimento}
					opcoes={props.empreendimentos}
					aoEscolher={props.aoTrocarEmpreendimento}
				/>
			</Cabecalho>
			{props.capa ? (
				<img className="dwhub-capa-faixa" src={props.capa} alt={props.empreendimento} decoding="async" />
			) : null}
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDeImoveis)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			>
				<Busca
					placeholder="Buscar bloco ou número"
					largura={300}
					valor={props.busca}
					aoMudar={props.aoBuscar}
				/>
			</Abas>
			<div className="dwhub-cartoes">
				{props.unidades.map(u => (
					<article key={u.id} className="dwhub-cartao-unidade">
						<div className="dwhub-cartao-planta">
							<Scan size={34} />
						</div>
						<div className="dwhub-cartao-conteudo">
							<div className="dwhub-cartao-topo">
								<strong>{u.unidade}</strong>
								<Selo tom={ESTADO[u.estado].tom}>{ESTADO[u.estado].rotulo}</Selo>
							</div>
							<p>{u.detalhe}</p>
							<div className="dwhub-cartao-rodape">
								<strong>{u.valor}</strong>
								{u.acao ? (
									<LinkDeAcao carregando={props.agindo === u.id} aoClicar={() => props.aoAgir?.(u.id)}>
										{u.acao}
									</LinkDeAcao>
								) : null}
							</div>
						</div>
					</article>
				))}
			</div>
		</TelaHub>
	)
}

/**
 * B10 sem nenhum empreendimento no estoque: a tela ficava no esqueleto para sempre, esperando as
 * unidades de um empreendimento que não existe (anexo B, item 25).
 */
export function ImoveisSemEmpreendimento({ iniciais }: { iniciais: string }) {
	return (
		<TelaHub navbar={{ ...NAVBAR_DO_CORRETOR, ativa: 'imoveis', iniciais }}>
			<Cabecalho titulo="Imóveis" subtitulo="Consulta apenas, o estoque é do Gerente" />
			<p className="dwhub-estado">
				Nenhum empreendimento à venda ainda. Quem cadastra e publica é o Gerente.
			</p>
		</TelaHub>
	)
}
