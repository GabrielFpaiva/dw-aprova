import { LoaderCircle, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * `verde`: verde cheio com texto branco, o "Iniciar negociação" da B16 (task 56). `apagado`: a ação que espera outra
 * coisa, em $border com texto $text-muted (o "Iniciar negociação" enquanto a pré-aprovação do app está em análise, y2F4k).
 */
export type VarianteBotao =
	| 'primario'
	| 'secundario'
	| 'recusar'
	| 'aprovar'
	| 'verde'
	| 'destrutivo'
	| 'apagado'

export interface BotaoProps {
	variante: VarianteBotao
	icone?: LucideIcon
	aoClicar?: () => void
	desabilitado?: boolean
	/** O botão de dentro de uma linha de lista: 48 de altura, raio 12, texto 14 (B05 · Ações). */
	compacto?: boolean
	/** 40 de altura e padding 12 dos lados: as ações das linhas da pré-aprovação (`y2F4k`). */
	baixo?: boolean
	/** Pinta só o texto, sem mexer na borda — o "Cancelar" da B05. */
	tom?: 'danger'
	/** Por que está desligado (vai no `title`): pedido antigo na B08, sem negociação na B09. */
	dica?: string
	/**
	 * A ação está em andamento: o ícone vira um anel girando, o clique não passa (um segundo clique
	 * não dispara de novo) e o botão anuncia `aria-busy`, sem perder o foco. Sem isso, o botão parado passa a sensação de que o
	 * clique não foi.
	 */
	carregando?: boolean
	/**
	 * Outra ação da mesma tela está em voo (lista de revisão §3, "Duas ações da mesma tela em voo"): o clique
	 * não passa e o botão anuncia `aria-disabled`, sem girar e sem o `disabled` nativo, pelo mesmo motivo do
	 * `carregando` (o foco não cai no começo da página).
	 */
	inerte?: boolean
	children: ReactNode
}

/** C · Botão (fsoOG), C · Botão secundário (D17x6v) e o par Recusar/Aprovar do A01. */
export function Botao({
	variante,
	icone: Icone,
	aoClicar,
	desabilitado,
	compacto,
	baixo,
	tom,
	dica,
	carregando,
	inerte,
	children,
}: BotaoProps) {
	return (
		<button
			type="button"
			className="dwhub-botao"
			data-slot="botao"
			data-variante={variante}
			data-compacto={compacto || undefined}
			data-baixo={baixo || undefined}
			data-tom={tom}
			// carregando não usa `disabled`: o botão desligado perde o foco, e quem está no teclado
			// cairia no começo da página no meio da ação. O clique é que não passa.
			onClick={carregando || inerte ? undefined : aoClicar}
			disabled={desabilitado}
			aria-disabled={carregando || inerte || undefined}
			aria-busy={carregando || undefined}
			title={dica}
		>
			{carregando ? (
				<LoaderCircle className="dwhub-girando" size={18} aria-hidden />
			) : Icone ? (
				<Icone size={18} />
			) : null}
			{children}
		</button>
	)
}
