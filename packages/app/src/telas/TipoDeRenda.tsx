import { Briefcase, HandCoins, Layers } from 'lucide-react'
import type { TipoRenda } from '../api/tipos'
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

/**
 * 05B · Tipo de renda (`t72xN7`): tocar numa opção já escolhe (o desenho não tem "Continuar"). O apoio do pen é 20,
 * fora da escala: vai no 17 das outras telas (achado contra o pen).
 */
export function TipoDeRenda({
	aoEscolher,
	aoVoltar,
	ocupado,
	erro,
}: {
	aoEscolher: (tipo: TipoRenda) => void
	aoVoltar: () => void
	/** A opção que está sendo gravada: ela gira, e as outras esperam. */
	ocupado?: TipoRenda | null
	erro?: string
}) {
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_PREAPROVACAO}
			gapDasAcoes="gap-3.5"
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					{OPCOES.map(o => (
						<OpcaoGrande
							key={o.tipo}
							icone={o.icone}
							titulo={o.titulo}
							apoio={o.apoio}
							ocupado={Boolean(ocupado)}
							aoTocar={() => aoEscolher(o.tipo)}
						/>
					))}
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-2">
				<img src="/mascote/renda.png" alt="" width={342} height={170} className="h-auto w-full" />
				<Titulo menor>Como você recebe seu dinheiro?</Titulo>
				<Apoio>Isso muda só os documentos que vamos pedir.</Apoio>
			</div>
		</Tela>
	)
}
