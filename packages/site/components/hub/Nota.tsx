import type { LucideIcon } from 'lucide-react'

export type TomNota = 'navy' | 'danger' | 'green' | 'info' | 'warn'

/**
 * A caixa tonal de fim de formulário (C04 · Nota, A14 · Aviso): ícone de 18 e texto de 14, com
 * fundo e cor do tom. O A14 usa os quatro — navy (o que acontece ao salvar), danger (CPF repetido,
 * erro), green (criado) e info (criando).
 */
export function Nota({
	tom = 'navy',
	icone: Icone,
	children,
}: {
	tom?: TomNota
	icone: LucideIcon
	children: string
}) {
	return (
		<p className="dwhub-nota" data-tom={tom} role={tom === 'danger' ? 'alert' : 'note'}>
			<Icone size={18} />
			<span>{children}</span>
		</p>
	)
}
