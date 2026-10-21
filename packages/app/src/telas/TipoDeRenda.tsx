import { Briefcase, HandCoins, Layers } from 'lucide-react'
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
		icone: HandCoins,
		titulo: 'Sem carteira assinada',
		apoio: 'Trabalho por conta própria ou faço bicos',
	},
	{
		tipo: 'FORMAL_E_INFORMAL',
		icone: Layers,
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
 * 05B · Tipo de renda (`t72xN7`): tocar numa opção já escolhe (o desenho não tem "Continuar"). O apoio do pen é 20,
 * fora da escala: vai no 17 das outras telas (achado contra o pen). Com o estado civil (D-11), o campo vem logo depois
 * do apoio, e as opções de renda esperam por ele (`aria-disabled`, com o motivo escrito). O mascote do pen perdeu
 * altura para o campo caber: 84 de 170, cortado embaixo como o frame do pen.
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
				{estadoCivil ? (
					<div className="h-21 overflow-hidden">
						<img src="/mascote/renda.png" alt="" width={342} height={170} className="h-auto w-full" />
					</div>
				) : (
					<img src="/mascote/renda.png" alt="" width={342} height={170} className="h-auto w-full" />
				)}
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
