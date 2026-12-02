import { Building2, Info } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useRef } from 'react'
import { comTodos, rotuloDoFiltro } from '@/lib/hub/filtrosNaUrl'
import { Avatar } from '../Avatar'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { ETAPA_DO_INTERESSE } from '../etapas'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { DialogoDeDesfecho, type DialogoDeDesfechoProps } from './DialogoDeDesfecho'
import {
	DialogoDeEncerrarInteresse,
	type DialogoDeEncerrarInteresseProps,
} from './DialogoDeEncerrarInteresse'
import { Visita, type VisitaProps } from './Visita'

export type SituacaoDoInteresse =
	| 'AGUARDANDO_CONTATO'
	| 'CONTATO_FEITO'
	| 'VISITA_MARCADA'
	| 'CLIENTE_ESCOLHEU'
	| 'CONVERTIDO'
	| 'NAO_SELECIONADO'

/** A situação da linha da B05/B10 com o nome de `ETAPA_DO_INTERESSE`: um nome por estado. */
export const SITUACAO_DO_INTERESSE: Record<SituacaoDoInteresse, { rotulo: string; tom: TomSelo }> = {
	AGUARDANDO_CONTATO: ETAPA_DO_INTERESSE.RECEBIDO,
	CONTATO_FEITO: ETAPA_DO_INTERESSE.CONTATO_REALIZADO,
	VISITA_MARCADA: ETAPA_DO_INTERESSE.VISITA_AGENDADA,
	CLIENTE_ESCOLHEU: ETAPA_DO_INTERESSE.UNIDADE_ESCOLHIDA,
	CONVERTIDO: ETAPA_DO_INTERESSE.CONVERTIDO,
	NAO_SELECIONADO: ETAPA_DO_INTERESSE.NAO_SELECIONADO,
}

/** O que a linha oferece. `null` no rótulo desliga o botão (ver as lacunas na spec). */
export interface AcaoDaLinha {
	id: 'AGENDAR' | 'ATENDER' | 'REAGENDAR' | 'CANCELAR' | 'INICIAR_NEGOCIACAO' | 'DESFECHO' | 'ENCERRAR'
	rotulo: string
	/**
	 * "Cancelar" sai em $danger. "Iniciar negociação" sai em verde cheio com texto branco desde a
	 * task 56 (o pen ainda desenha $green-soft; a 36 leva a mudança a ele).
	 */
	tom?: 'danger' | 'green'
}

export interface InteresseNaFila {
	id: string
	iniciais: string
	cliente: string
	/** "Vista Norte · T1 · 1104 · 61 m² · R$ 281.000" */
	unidade: string
	/** "há 4 h" */
	quando: string
	situacao: SituacaoDoInteresse
	acoes: AcaoDaLinha[]
}

export interface InteressesProps {
	iniciais: string
	/** "4 novos · marcar interesse não bloqueia a unidade" */
	subtitulo: string
	/** Aberto, a lista mostra os encerrados e a ação vira "Ver ativos". */
	encerrados: boolean
	/** As opções do seletor "Todos os empreendimentos" (task 20): os da fila dele. */
	empreendimentos?: readonly { id: string; rotulo: string }[]
	/** O empreendimento escolhido; null é todos. */
	empreendimentoId?: string | null
	aoFiltrarEmpreendimento?: (id: string | null) => void
	interesses: InteresseNaFila[]
	/** Aberto, vira a B06 (agendar), a B11 (reagendar) ou a B13 (cancelar), por cima da lista. */
	visita?: VisitaProps
	/** Aberto, o diálogo do desfecho da visita, por cima da lista. */
	desfecho?: DialogoDeDesfechoProps
	/** Aberto, a confirmação de encerrar o interesse, por cima da lista. */
	encerrar?: DialogoDeEncerrarInteresseProps
	aoAlternarEncerrados?: () => void
	aoAgir?: (interesseId: string, acao: AcaoDaLinha['id']) => void
	/** A ação em andamento (`"<id>:<acao>"`): o botão dela gira. */
	ocupada?: string | null
}

/** B05 · Corretor — interesses (ywYcV). */
export function Interesses(props: InteressesProps) {
	/** A lista recebe o foco quando o diálogo fecha sem o botão que o abriu (a linha relida perdeu a ação). */
	const lista = useRef<HTMLDivElement>(null)
	const focoDeRetorno = () => lista.current
	const empreendimentos = comTodos('Todos os empreendimentos', props.empreendimentos ?? [])
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'clientes',
				iniciais: props.iniciais,
			}}
		>
			<Cabecalho titulo="Interesses" subtitulo={props.subtitulo}>
				<Seletor
					icone={Building2}
					nome="Filtrar por empreendimento"
					rotulo={rotuloDoFiltro(
						empreendimentos,
						props.empreendimentoId ?? null,
						'Todos os empreendimentos',
						'Empreendimento sem interesse nesta lista',
					)}
					opcoes={empreendimentos}
					// ligado com o empreendimento escolhido, inclusive o que saiu das opções (125-A, D-5)
					ativo={!!props.empreendimentoId}
					aoEscolher={id => props.aoFiltrarEmpreendimento?.(id || null)}
				/>
			</Cabecalho>
			<p className="dwhub-regra">
				<Info size={19} />
				<span>
					A unidade só fica indisponível quando você usar Iniciar negociação. Nesse momento, os outros
					interesses na mesma unidade são encerrados como Não selecionados.
				</span>
			</p>
			<Painel
				titulo={props.encerrados ? 'Interesses encerrados' : 'Interesses recebidos'}
				subtitulo="Ordenados pelo tempo desde a manifestação"
				acao={{
					rotulo: props.encerrados ? 'Ver ativos' : 'Ver encerrados',
					aoClicar: props.aoAlternarEncerrados,
				}}
			>
				<div ref={lista} className="dwhub-lista" tabIndex={-1}>
					{props.interesses.length === 0 ? (
						<p className="dwhub-vazio">
							{props.empreendimentoId
								? props.encerrados
									? 'Nenhum interesse encerrado neste empreendimento.'
									: 'Nenhum interesse neste empreendimento agora.'
								: props.encerrados
									? 'Nenhum interesse encerrado.'
									: 'Nenhum interesse recebido agora.'}
						</p>
					) : null}
					{props.interesses.map(item => (
						<div key={item.id} className="dwhub-linha-interesse">
							<Avatar iniciais={item.iniciais} />
							<span className="dwhub-linha-interesse-copy">
								<strong>{item.cliente}</strong>
								<span>{item.unidade}</span>
							</span>
							<span className="dwhub-decisao-meta">{item.quando}</span>
							<Selo tom={SITUACAO_DO_INTERESSE[item.situacao].tom}>
								{SITUACAO_DO_INTERESSE[item.situacao].rotulo}
							</Selo>
							<span className="dwhub-linha-interesse-acoes">
								{item.acoes.map(acao => (
									<Botao
										key={acao.id}
										variante={acao.tom === 'green' ? 'verde' : 'secundario'}
										compacto
										tom={acao.tom === 'danger' ? 'danger' : undefined}
										carregando={props.ocupada === `${item.id}:${acao.id}`}
										aoClicar={() => props.aoAgir?.(item.id, acao.id)}
									>
										{acao.rotulo}
									</Botao>
								))}
							</span>
						</div>
					))}
				</div>
			</Painel>
			<AnimatePresence>
				{props.visita ? <Visita {...props.visita} focoDeRetorno={focoDeRetorno} /> : null}
				{props.desfecho ? <DialogoDeDesfecho {...props.desfecho} focoDeRetorno={focoDeRetorno} /> : null}
				{props.encerrar ? (
					<DialogoDeEncerrarInteresse {...props.encerrar} focoDeRetorno={focoDeRetorno} />
				) : null}
			</AnimatePresence>
		</TelaHub>
	)
}
