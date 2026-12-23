import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * A ação em texto verde de uma linha ("Bloquear", "Desativar", "Pedir acesso ao Gerente"): o
 * `button.dwhub-link` de sempre, agora com `carregando` — o anel gira ao lado do rótulo
 * (`.dwhub-link[aria-busy]` no catálogo) e o clique não passa até a ação acabar. Com `forma="botao"`,
 * a mesma ação como botão pequeno de contorno (a A02, alterações de 01/10); `destaque` o enche de verde.
 */
export function LinkDeAcao({
	aoClicar,
	carregando,
	inerte,
	desabilitado,
	tom,
	forma,
	destaque,
	icone: Icone,
	rotulo,
	children,
}: {
	aoClicar?: () => void
	carregando?: boolean
	/** O clique não passa por ora, sem girar e sem perder o foco: o `inerte` do `Botao`. */
	inerte?: boolean
	desabilitado?: boolean
	tom?: 'danger' | 'info'
	forma?: 'botao'
	destaque?: boolean
	icone?: LucideIcon
	/** O nome acessível quando o texto se repete na lista: "Cancelar pedido: Declaração do empregador". */
	rotulo?: string
	children: ReactNode
}) {
	return (
		<button
			type="button"
			className="dwhub-link"
			data-slot="link"
			data-tom={tom}
			data-forma={forma}
			data-destaque={destaque || undefined}
			aria-label={rotulo}
			disabled={desabilitado}
			aria-disabled={carregando || inerte || undefined}
			aria-busy={carregando || undefined}
			// como no `Botao carregando`: sem `disabled`, para o foco ficar no link durante a ação
			onClick={carregando || inerte ? undefined : aoClicar}
		>
			{Icone ? <Icone size={14} aria-hidden /> : null}
			{children}
		</button>
	)
}
