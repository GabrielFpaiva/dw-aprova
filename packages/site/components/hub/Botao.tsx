import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type VarianteBotao = 'primario' | 'secundario' | 'recusar' | 'aprovar' | 'destrutivo'

export interface BotaoProps {
	variante: VarianteBotao
	icone?: LucideIcon
	aoClicar?: () => void
	desabilitado?: boolean
	/** O botão de dentro de uma linha de lista: 48 de altura, raio 12, texto 14 (B05 · Ações). */
	compacto?: boolean
	/** Pinta só o texto, sem mexer na borda — o "Cancelar" da B05. */
	tom?: 'danger'
	/** Por que está desligado (vai no `title`): pedido antigo na B08, sem negociação na B09. */
	dica?: string
	children: ReactNode
}

/** C · Botão (fsoOG), C · Botão secundário (D17x6v) e o par Recusar/Aprovar do A01. */
export function Botao({
	variante,
	icone: Icone,
	aoClicar,
	desabilitado,
	compacto,
	tom,
	dica,
	children,
}: BotaoProps) {
	return (
		<button
			type="button"
			className="dwhub-botao"
			data-slot="botao"
			data-variante={variante}
			data-compacto={compacto || undefined}
			data-tom={tom}
			onClick={aoClicar}
			disabled={desabilitado}
			title={dica}
		>
			{Icone ? <Icone size={18} /> : null}
			{children}
		</button>
	)
}
