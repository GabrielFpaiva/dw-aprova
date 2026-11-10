import { Briefcase, Coins, Stack } from '@phosphor-icons/react'
import type { EstadoCivil, TipoRenda } from '../api/tipos'
import { ESTADOS_CIVIS, TEXTO_ESCOLHA_ANTES_O_ESTADO_CIVIL } from '../lib/estadoCivil'
import { CampoDeEscolha } from '../ui/CampoDeEscolha'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { OpcaoGrande } from '../ui/OpcaoGrande'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_PREAPROVACAO } from './PreAprovacaoIntro'

const OPCOES: { tipo: TipoRenda; icone: typeof Briefcase; titulo: string; apoio: string }[] = [
	{
		tipo: 'FORMAL',
		icone: Briefcase,
		titulo: 'Com carteira assinada',
		apoio: 'Recebo contracheque todo mês',
	},
	{
		tipo: 'INFORMAL',
		icone: Coins,
		titulo: 'Sem carteira assinada',
		apoio: 'Trabalho por conta própria ou faço bicos',
	},
	{
		tipo: 'FORMAL_E_INFORMAL',
		icone: Stack,
		titulo: 'As duas',
		apoio: 'Tenho carteira e também uma renda por fora',
	},
]

/** O estado civil da 05B (task 106, D-11). Sem esta prop, a tela é a de antes: a API sem a rota nova não tem o campo. */
export type EstadoCivilDaTela = {
	/** O escolhido agora (o declarado, ou o que a pessoa tocou); `null` sem escolha: as opções de renda esperam. */
	valor: EstadoCivil | null
	aoMudar: (estadoCivil: EstadoCivil) => void
	/** Durante o envio o campo é só leitura. */
	ocupado?: boolean
}

const ID_DO_AVISO = 'aviso-do-estado-civil'

/**
 * 05B · Tipo de renda (`t72xN7`): tocar numa opção já escolhe (o desenho não tem "Continuar"). O apoio do pen era 20,
 * fora da escala; o código usa o 17 das outras telas, e a task 119.3 pôs o pen no 17 (`N5l5T`). Com o estado civil
 * (D-11), o campo vem logo depois do apoio, e as opções de renda esperam por ele (`aria-disabled`, com o motivo
 * escrito). O mascote (o corretor de prancheta, de corpo inteiro) cabe inteiro numa caixa de 160 de altura, com ou sem
 * o campo (task 119.3).
 */
export function TipoDeRenda({
	aoEscolher,
	aoVoltar,
	ocupado,
	erro,
	estadoCivil,
}: {
	aoEscolher: (tipo: TipoRenda) => void
	aoVoltar: () => void
	/** A opção que está sendo gravada: ela gira, e as outras esperam. */
	ocupado?: TipoRenda | null
	erro?: string
	estadoCivil?: EstadoCivilDaTela
}) {
	const esperaOEstadoCivil = estadoCivil !== undefined && estadoCivil.valor === null
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_PREAPROVACAO}
			gapDasAcoes="gap-3.5"
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					{esperaOEstadoCivil && (
						<p id={ID_DO_AVISO} className="w-full text-ink-soft text-nota">
							{TEXTO_ESCOLHA_ANTES_O_ESTADO_CIVIL}
						</p>
					)}
					{OPCOES.map(o => (
						<OpcaoGrande
							key={o.tipo}
							icone={o.icone}
							titulo={o.titulo}
							apoio={o.apoio}
							ocupado={Boolean(ocupado)}
							bloqueado={esperaOEstadoCivil}
							descritoPor={ID_DO_AVISO}
							aoTocar={() => aoEscolher(o.tipo)}
						/>
					))}
				</>
			}
		>
			<div className={`flex flex-col px-6 pt-2 ${estadoCivil ? 'gap-3' : 'gap-4'}`}>
				<img
					src="/mascote/corretor-prancheta.png"
					alt=""
					width={125}
					height={320}
					className="h-40 w-full object-contain"
				/>
				<Titulo menor>Como você recebe seu dinheiro?</Titulo>
				<Apoio>Isso muda só os documentos que vamos pedir.</Apoio>
				{estadoCivil && (
					<CampoDeEscolha
						rotulo="Seu estado civil"
						valor={estadoCivil.valor}
						opcoes={ESTADOS_CIVIS}
						aoMudar={estadoCivil.aoMudar}
						somenteLeitura={estadoCivil.ocupado}
					/>
				)}
			</div>
		</Tela>
	)
}
