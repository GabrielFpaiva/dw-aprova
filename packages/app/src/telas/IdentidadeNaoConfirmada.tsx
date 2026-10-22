import {
	Clock,
	DeviceMobile,
	Eyeglasses,
	type Icon,
	IdentificationCard,
	Scan,
	Sun,
	UserFocus,
} from '@phosphor-icons/react'
import { Botao, BotaoLink } from '../ui/Botao'
import { Dica } from '../ui/Dica'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_IDENTIDADE } from './Identidade'

export type MotivoDaRecusa = 'rosto' | 'documento' | 'esgotado'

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
	esgotado: {
		titulo: 'Você já tentou muitas vezes hoje',
		apoio: 'Fale com a DW pelo WhatsApp para continuar.',
		icone: Clock,
		dicas: [],
	},
}

type Props = {
	motivo: MotivoDaRecusa
	urlDoWhatsapp: string
	aoTentarDeNovo: () => void
	aoVoltar: () => void
}

/**
 * 04H · Não confirmado: o rosto (`kiKGu`), o documento (`ExqfG`) ou as tentativas esgotadas (`O4di3H`, só "Falar
 * com a DW"). O WhatsApp é o da DW (plano P14). O texto não conta o motivo da Didit: só o que a pessoa pode fazer.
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
				motivo === 'esgotado' ? (
					<BotaoLink {...whatsapp}>Falar com a DW</BotaoLink>
				) : (
					<>
						<Botao onClick={aoTentarDeNovo}>Tentar de novo</Botao>
						<a {...whatsapp} className="font-semibold text-corpo text-ink-soft leading-natural">
							Falar com a DW
						</a>
					</>
				)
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
				{dicas.length > 0 && (
					<div className="flex flex-col gap-3">
						{dicas.map(([icone, texto]) => (
							<Dica key={texto} icone={icone} cor="navy">
								{texto}
							</Dica>
						))}
					</div>
				)}
			</div>
		</Tela>
	)
}
