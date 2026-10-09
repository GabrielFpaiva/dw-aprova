import { Building2, Layers } from 'lucide-react'
import { PREFERENCIAS_DE_ANDAR, type PreferenciaDeAndar } from '@/lib/hub/preferenciaDeAndar'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { LinkDeAcao } from '../LinkDeAcao'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

/** Um cartão da B10 (task 93): o empreendimento à venda, com o valor do prédio. */
export interface EmpreendimentoAVenda {
	id: string
	nome: string
	/** "R$ 281.000", ou "Valor a informar" enquanto o Gerente não informa o valor do prédio. */
	valor: string
	/** A primeira imagem da galeria, assinada; sem ela, o ícone do prédio. */
	capa: string | null
}

const OPCOES_DE_ANDAR = PREFERENCIAS_DE_ANDAR.map(p => ({ valor: p.id, rotulo: p.rotulo }))

export interface ImoveisDoCorretorProps {
	iniciais: string
	subtitulo: string
	empreendimentos: EmpreendimentoAVenda[]
	busca: string
	aoBuscar?: (texto: string) => void
	/**
	 * Com um cliente escolhido (`?cliente=`): "Registrar interesse" ou "Iniciar negociação", e cada cartão
	 * pede a preferência de andar antes. Sem cliente, `null`: a B10 é só consulta.
	 */
	acao: string | null
	/** A preferência escolhida em cada cartão, pelo id do empreendimento. */
	preferencias?: Readonly<Record<string, PreferenciaDeAndar | undefined>>
	aoEscolherPreferencia?: (empreendimentoId: string, preferencia: PreferenciaDeAndar | undefined) => void
	aoAgir?: (empreendimentoId: string) => void
	/** O empreendimento sendo aberto ou registrado agora: o link dele gira até a próxima tela. */
	agindo?: string | null
	/** O verde da navbar: abre o diálogo que escolhe o cliente e leva à B07 (`useNegociacaoPeloEstoque`). */
	aoIniciarNegociacao: () => void
}

/**
 * B10 · Corretor — imóveis (wcGVg). Task 93 (reunião de 08/10): ninguém cadastra unidade, então a B10 lista
 * os empreendimentos à venda com o valor do prédio, e o cliente escolhe só a preferência de andar. O pen
 * ainda desenha a grade de unidades com abas por estado: a régua acusa essa diferença até o pen mudar.
 */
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
				<Busca
					placeholder="Buscar empreendimento"
					largura={300}
					valor={props.busca}
					aoMudar={props.aoBuscar}
				/>
			</Cabecalho>
			{props.empreendimentos.length === 0 ? (
				<p className="dwhub-estado">Nenhum empreendimento com esse nome.</p>
			) : null}
			<div className="dwhub-cartoes">
				{props.empreendimentos.map(e => (
					<article key={e.id} className="dwhub-cartao-unidade" aria-label={e.nome}>
						<div className="dwhub-cartao-planta">
							{e.capa ? (
								<img className="dwhub-capa-faixa" src={e.capa} alt="" decoding="async" />
							) : (
								<Building2 size={34} />
							)}
						</div>
						<div className="dwhub-cartao-conteudo">
							<div className="dwhub-cartao-topo">
								<strong>{e.nome}</strong>
							</div>
							<p>Valor do empreendimento</p>
							<div className="dwhub-cartao-rodape">
								<strong>{e.valor}</strong>
							</div>
							{props.acao ? (
								<EscolhaDoAndar
									acao={props.acao}
									preferencia={props.preferencias?.[e.id]}
									agindo={props.agindo === e.id}
									aoEscolher={p => props.aoEscolherPreferencia?.(e.id, p)}
									aoAgir={() => props.aoAgir?.(e.id)}
								/>
							) : null}
						</div>
					</article>
				))}
			</div>
		</TelaHub>
	)
}

/** A preferência de andar e a ação do cartão: a ação só liga com o andar escolhido. */
function EscolhaDoAndar(props: {
	acao: string
	preferencia: PreferenciaDeAndar | undefined
	agindo: boolean
	aoEscolher: (preferencia: PreferenciaDeAndar | undefined) => void
	aoAgir: () => void
}) {
	return (
		<>
			<CampoDeEscolha
				rotulo="Preferência de andar"
				icone={Layers}
				vazio="Escolha o andar"
				opcoes={OPCOES_DE_ANDAR}
				value={props.preferencia ?? ''}
				onChange={evento => props.aoEscolher((evento.target.value || undefined) as PreferenciaDeAndar)}
			/>
			<div className="dwhub-cartao-rodape">
				<LinkDeAcao carregando={props.agindo} desabilitado={!props.preferencia} aoClicar={props.aoAgir}>
					{props.acao}
				</LinkDeAcao>
			</div>
		</>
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
