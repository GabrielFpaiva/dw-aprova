import {
	Building2,
	CalendarRange,
	Check,
	Eye,
	Gift,
	HandCoins,
	Landmark,
	type LucideIcon,
	PiggyBank,
	Receipt,
	Wallet,
} from 'lucide-react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { Colunas } from '../Colunas'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'
import { type SimulacaoNaLista, Simulacoes } from './Simulacoes'

/** Os campos de `ValoresInput` da API, na ordem do pen. */
export type CampoDaSimulacao =
	| 'valorUnidade'
	| 'rendaConsiderada'
	| 'entrada'
	| 'subsidio'
	| 'fgts'
	| 'valorFinanciado'
	| 'prazoMeses'
	| 'parcelaEstimada'

const LINHAS: [CampoDaSimulacao, string, LucideIcon][][] = [
	[
		['valorUnidade', 'Valor da unidade', Building2],
		['rendaConsiderada', 'Renda considerada', Wallet],
	],
	[
		['entrada', 'Entrada', HandCoins],
		['subsidio', 'Subsídio', Gift],
	],
	[
		['fgts', 'FGTS', PiggyBank],
		['valorFinanciado', 'Valor financiado', Landmark],
	],
	[
		['prazoMeses', 'Prazo', CalendarRange],
		['parcelaEstimada', 'Parcela estimada', Receipt],
	],
]

export interface CadastrarSimulacaoProps {
	iniciais: string
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704 · processo 2026-0841" */
	subtitulo: string
	/** O texto de cada campo como a pessoa vê ("R$ 342.000", "360 meses"). */
	valores: Record<CampoDaSimulacao, string>
	aoMudar?: (campo: CampoDaSimulacao, valor: string) => void
	anteriores: SimulacaoNaLista[]
	salvando?: boolean
	erro?: string
	aoSalvar?: () => void
	aoCancelar?: () => void
}

/** C04 · Correspondente — cadastrar simulação (YjEGi). */
export function CadastrarSimulacao(props: CadastrarSimulacaoProps) {
	return (
		<TelaHub
			navbar={{
				ativa: 'financiamentos',
				areas: AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
				temNotificacao: true,
				acao: {
					rotulo: 'Salvar simulação',
					icone: Check,
					aoClicar: props.salvando ? undefined : props.aoSalvar,
				},
			}}
		>
			<Cabecalho titulo="Cadastrar simulação" subtitulo={props.subtitulo} />
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo="Simulações anteriores" subtitulo="Histórico do processo">
							<Simulacoes simulacoes={props.anteriores} />
						</Painel>
						<div className="dwhub-acoes-do-formulario">
							{props.erro ? (
								<p className="dwhub-erro" role="alert">
									{props.erro}
								</p>
							) : null}
							<Botao
								variante="primario"
								icone={Check}
								desabilitado={props.salvando}
								aoClicar={props.aoSalvar}
							>
								{props.salvando ? 'Salvando…' : 'Salvar simulação'}
							</Botao>
							<Botao variante="secundario" aoClicar={props.aoCancelar}>
								Cancelar
							</Botao>
						</div>
					</>
				}
			>
				<Painel titulo="Dados da simulação" subtitulo="Valores conforme o simulador da Caixa">
					<div className="dwhub-formulario">
						{LINHAS.map(linha => (
							<div key={linha[0][0]} className="dwhub-formulario-linha">
								{linha.map(([campo, rotulo, icone]) => (
									<Campo
										key={campo}
										rotulo={rotulo}
										icone={icone}
										inputMode={campo === 'prazoMeses' ? 'numeric' : 'decimal'}
										value={props.valores[campo]}
										onChange={e => props.aoMudar?.(campo, e.target.value)}
									/>
								))}
							</div>
						))}
						<p className="dwhub-nota">
							<Eye size={18} />
							No app, o cliente vê só situação, valor da unidade, entrada, parcela estimada e a data da última
							atualização.
						</p>
					</div>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
