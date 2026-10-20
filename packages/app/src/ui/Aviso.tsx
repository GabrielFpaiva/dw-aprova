import { Info, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * `atencao` é o `warn-soft` das faixas de antes; `informacao` é a do 13 em análise (`c3IGs`), no `navy-soft`;
 * `sucesso` é o padrão do componente, em `green-soft` com o texto `ink` (a identidade já validada da 05A, `FEnhe`).
 */
export type TomDoAviso = 'atencao' | 'informacao' | 'sucesso'

const TOM: Record<TomDoAviso, { fundo: string; texto: string; icone?: string }> = {
	atencao: { fundo: 'bg-warn-soft', texto: 'text-warn-text' },
	informacao: { fundo: 'bg-navy-soft', texto: 'text-navy' },
	sucesso: { fundo: 'bg-green-soft', texto: 'text-ink', icone: 'text-green-dark' },
}

/**
 * `C2 · Aviso` (`J5DP1Q`): ícone de 22 e texto 16/600 na cor do tom. É o aviso da sessão que terminou (01), dos
 * termos que mudaram (03) e as faixas do 13 (frente 4). A `acao` vai embaixo do texto, a 6 dele (o "Ver detalhes"
 * da recusada, `hD8oM`).
 */
export function Aviso({
	children,
	icone: Icone = Info,
	tom = 'atencao',
	acao,
}: {
	children: ReactNode
	icone?: LucideIcon
	tom?: TomDoAviso
	acao?: ReactNode
}) {
	const { fundo, texto, icone = texto } = TOM[tom]
	return (
		<div role="status" className={`flex w-full gap-3 rounded-campo p-4 ${fundo}`}>
			<Icone size={22} aria-hidden="true" className={`shrink-0 ${icone}`} />
			<div className="flex flex-col gap-1.5">
				<p className={`font-semibold text-corpo leading-aviso ${texto}`}>{children}</p>
				{acao}
			</div>
		</div>
	)
}
