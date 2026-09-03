import type { Metadata } from 'next'
import { PaginaSimples } from '@/components/PaginaSimples'

export const metadata: Metadata = {
	title: 'Dúvidas frequentes — dwimoveisjp',
	description: 'Entrada, prazo, nome negativado, FGTS e custo do atendimento.',
}

/**
 * Em construção. As respostas ficam abertas, sem sanfona: esconder resposta atrás de
 * clique é ruim para o público do handoff.
 */
export default function Duvidas() {
	return (
		<PaginaSimples
			titulo="Dúvidas frequentes"
			convite="Sua dúvida não pode esperar esta página. Pergunte direto a um corretor."
		>
			<p>
				As perguntas que mais recebemos são sobre entrada, prazo de análise, nome negativado, uso do FGTS e
				quanto custa o atendimento. Ele é gratuito.
			</p>
			<p>As respostas completas entram aqui em breve, escritas sem jargão.</p>
		</PaginaSimples>
	)
}
