import {
	DeviceMobile,
	Eyeglasses,
	type Icon,
	IdentificationCard,
	Scan,
	Sun,
	UserFocus,
} from '@phosphor-icons/react'
import { Botao } from '../ui/Botao'
import { Dica } from '../ui/Dica'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_IDENTIDADE } from './Identidade'

export type MotivoDaRecusa = 'rosto' | 'documento'

type Texto = { titulo: string; apoio: string; icone: Icon; dicas: [Icon, string][] }

const TEXTOS: Record<MotivoDaRecusa, Texto> = {
	rosto: {
		titulo: 'Não conseguimos confirmar seu rosto',
		apoio: 'Costuma ser a luz. Tente num lugar claro, sem óculos escuros nem boné.',
		icone: UserFocus,
		dicas: [
			[Sun, 'Fique de frente para uma luz'],
			[Eyeglasses, 'Tire óculos escuros, boné ou máscara'],
			[DeviceMobile, 'Segure o celular na altura dos olhos'],
		],
	},
	documento: {
		titulo: 'Não conseguimos ler seu documento',
		apoio: 'Use o RG ou a CNH, com a foto à vista e sem reflexo.',
		icone: IdentificationCard,
		dicas: [
			[IdentificationCard, 'Use o RG ou a CNH, fora do plástico'],
			[Sun, 'Num lugar claro, sem reflexo na foto'],
			[Scan, 'Com o documento inteiro na tela'],
		],
	},
}

type Props = {
	motivo: MotivoDaRecusa
	urlDoWhatsapp: string
	aoTentarDeNovo: () => void
	aoVoltar: () => void
}

/**
 * 04H · Não confirmado: o rosto (`kiKGu`) ou o documento (`ExqfG`). O WhatsApp é o da DW (plano P14). O texto não
 * conta as notas: só o que a pessoa pode fazer. Sem limite de tentativas (spec de 17/11): o "esgotado" saiu.
 */
export function IdentidadeNaoConfirmada({ motivo, urlDoWhatsapp, aoTentarDeNovo, aoVoltar }: Props) {
	const { titulo, apoio, icone: Icone, dicas } = TEXTOS[motivo]
	const whatsapp = { href: urlDoWhatsapp, target: '_blank', rel: 'noopener noreferrer' }
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_IDENTIDADE}
			gapDasAcoes="gap-3.5"
			acoes={
				<>
					<Botao onClick={aoTentarDeNovo}>Tentar de novo</Botao>
					<a {...whatsapp} className="font-semibold text-corpo text-ink-soft leading-natural">
						Falar com a DW
					</a>
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-2.5">
				<Titulo menor>{titulo}</Titulo>
				<Apoio>{apoio}</Apoio>
				<div className="flex h-50 items-center justify-center">
					<span className="flex size-32 items-center justify-center rounded-full bg-warn-soft text-warn-text">
						<Icone size={56} aria-hidden="true" />
					</span>
				</div>
				<div className="flex flex-col gap-3">
					{dicas.map(([icone, texto]) => (
						<Dica key={texto} icone={icone} cor="navy">
							{texto}
						</Dica>
					))}
				</div>
			</div>
		</Tela>
	)
}
