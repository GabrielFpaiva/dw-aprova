import type { ReactNode } from 'react'

/**
 * A ação em texto verde de uma linha ("Bloquear", "Desativar", "Pedir acesso ao Gerente"): o
 * `button.dwhub-link` de sempre, agora com `carregando` — o anel gira ao lado do rótulo
 * (`.dwhub-link[aria-busy]` no catálogo) e o clique não passa até a ação acabar.
 */
export function LinkDeAcao({
	aoClicar,
	carregando,
	desabilitado,
	tom,
	children,
}: {
	aoClicar?: () => void
	carregando?: boolean
	desabilitado?: boolean
	tom?: 'danger' | 'info'
	children: ReactNode
}) {
	return (
		<button
			type="button"
			className="dwhub-link"
			data-slot="link"
			data-tom={tom}
			disabled={desabilitado}
			aria-disabled={carregando || undefined}
			aria-busy={carregando || undefined}
			// como no `Botao carregando`: sem `disabled`, para o foco ficar no link durante a ação
			onClick={carregando ? undefined : aoClicar}
		>
			{children}
		</button>
	)
}
