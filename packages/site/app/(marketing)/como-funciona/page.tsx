import type { Metadata } from 'next'
import { PaginaSimples } from '@/components/PaginaSimples'
import { COMO_FUNCIONA } from '@/lib/conteudo'

export const metadata: Metadata = {
	title: 'Como funciona — dwimoveisjp',
	description: 'Do CPF à chave: os três passos para sair do aluguel com o Minha Casa Minha Vida.',
}

export default function ComoFunciona() {
	return (
		<PaginaSimples
			titulo="Como funciona"
			convite="Se ficou alguma dúvida, um corretor responde por mensagem, sem compromisso."
		>
			{COMO_FUNCIONA.vendemos.map(paragrafo => (
				<p key={paragrafo}>{paragrafo}</p>
			))}

			<h2>Perto de você</h2>
			<ul className="atendimento">
				{COMO_FUNCIONA.atendimento.map(forma => (
					<li key={forma.titulo}>
						<strong>{forma.titulo}</strong>
						{forma.detalhe}
					</li>
				))}
			</ul>
			<p>{COMO_FUNCIONA.correspondente}</p>

			<h2>Os três passos</h2>
			<ol className="passos">
				{COMO_FUNCIONA.passos.map(passo => (
					<li key={passo.titulo}>
						<strong>{passo.titulo}</strong>
						{passo.detalhe}
					</li>
				))}
			</ol>
		</PaginaSimples>
	)
}
