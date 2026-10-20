import { ArrowRight, ClipboardCheck } from 'lucide-react'
import Link from 'next/link'

/**
 * O cartão "Pré-aprovações para revisar (N)" (`TFrcJ`; task 29, frente 4) na Visão geral do corretor e do Gerente:
 * abre a fila, fora do menu, que está em toda tela do Hub (plano P18). Sem pré-aprovação esperando, some.
 */
export function CartaoDePreAprovacoes({ quantidade }: { quantidade: number }) {
	if (quantidade <= 0) return null
	return (
		<Link
			className="dwhub-cartao-pre-aprovacoes"
			data-slot="cartao-pre-aprovacoes"
			href="/dwhub/pre-aprovacoes"
		>
			<span className="dwhub-cartao-pre-aprovacoes-icone">
				<ClipboardCheck size={22} />
			</span>
			<span className="dwhub-cartao-pre-aprovacoes-copy">
				<strong>Pré-aprovações para revisar ({quantidade})</strong>
				<span>Clientes do app mandaram os documentos. Revise para liberar a negociação.</span>
			</span>
			<span className="dwhub-cartao-pre-aprovacoes-acao">
				Ver a fila
				<ArrowRight size={18} />
			</span>
		</Link>
	)
}
