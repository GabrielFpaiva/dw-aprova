import type { Metadata } from 'next'
import { PaginaSimples } from '@/components/PaginaSimples'

export const metadata: Metadata = {
	title: 'Como funciona — dwimoveisjp',
	description: 'Do CPF à chave: os três passos para sair do aluguel com o Minha Casa Minha Vida.',
}

/** Em construção. Os três passos ainda não foram redigidos — ver a spec da landing. */
export default function ComoFunciona() {
	return (
		<PaginaSimples
			titulo="Como funciona"
			convite="Enquanto esta página não fica pronta, um corretor explica os passos por mensagem, sem compromisso."
		>
			<p>
				São três passos, e o corretor faz cada um junto com você: conferir se o seu nome passa na análise,
				escolher o apartamento e assinar na Caixa.
			</p>
			<p>Estamos escrevendo esta página com calma, porque ela precisa ser entendida de primeira.</p>
		</PaginaSimples>
	)
}
