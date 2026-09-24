import { Check } from 'lucide-react'

export interface CampoDeConfirmacaoProps {
	/** A frase que a pessoa confirma, em primeira pessoa: "Confirmo que…". */
	rotulo: string
	marcado: boolean
	/** O que está errado. Pinta o contorno e a marca de `$danger` (A14.2). */
	erro?: string
	desabilitado?: boolean
	/** Sem isto a linha só mostra o que foi confirmado (A14.1, A14.3 a A14.6). */
	aoMarcar?: (marcado: boolean) => void
}

/**
 * A14 · Confirmação de consentimento: a mesma linha da escolha do C07 (`dwhub-opcao`), com marca
 * quadrada e uma caixa em vez de um rádio. Existe uma por formulário — o admin ou o corretor
 * confirma ter a autorização de quem está na frente dele antes de o CPF ir ao bureau.
 */
export function CampoDeConfirmacao({
	rotulo,
	marcado,
	erro,
	desabilitado,
	aoMarcar,
}: CampoDeConfirmacaoProps) {
	return (
		<label
			className="dwhub-opcao"
			data-slot="opcao"
			data-tipo="confirmacao"
			data-escolhida={marcado || undefined}
			data-erro={erro ? true : undefined}
		>
			<input
				type="checkbox"
				checked={marcado}
				disabled={desabilitado}
				aria-invalid={erro ? true : undefined}
				onChange={e => aoMarcar?.(e.target.checked)}
			/>
			<span className="dwhub-opcao-marca">{marcado ? <Check size={11} strokeWidth={3} /> : null}</span>
			{rotulo}
		</label>
	)
}
