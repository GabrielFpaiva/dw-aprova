import type { Metadata } from 'next'
import { Barra } from '@/components/hero/Barra'
import { WHATSAPP } from '@/lib/conteudo'

export const metadata: Metadata = {
	title: 'Excluir a conta do app — DW Imóveis JP',
	description:
		'Como pedir a exclusão da sua conta e dos seus dados no app DW Aprova, com ou sem o app instalado.',
	alternates: { canonical: '/excluir-conta' },
}

/**
 * O link de exclusão que o Google Play pede (Segurança dos dados). Diz o mesmo que a confirmação do Perfil no app e a
 * seção "Como pedir a exclusão" dos termos, sem mexer neles (mudar os termos muda a versão que a API exige). Mesmo
 * molde da página dos termos: barra clara e o sentinela no título.
 */
export default function PaginaDeExcluirConta() {
	return (
		<main className="lp lp-interna">
			<div className="lp-barra">
				<Barra tom="claro" />
			</div>
			<article className="termos">
				<header className="termos-topo">
					<h1>Excluir a conta do app</h1>
					<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
				</header>
				<p>
					Esta página vale para o app DW Aprova, da DW Imóveis JP. Você pode pedir a exclusão da sua conta e
					dos seus dados de dois jeitos.
				</p>

				<h2>Pelo app</h2>
				<ol>
					<li>Entre no app com o seu CPF.</li>
					<li>Toque em Perfil, na barra de baixo.</li>
					<li>Toque em “Excluir minha conta e dados” e confirme o pedido.</li>
				</ol>

				<h2>Sem o app</h2>
				<p>
					Fale com a DW pelo <a href={WHATSAPP}>WhatsApp</a>, informe o seu CPF e peça para excluir a sua
					conta e os seus dados.
				</p>

				<h2>O que acontece depois</h2>
				<p>
					A equipe da DW confirma que o pedido é seu, analisa e responde em até 15 dias. Nada é apagado na
					hora. A exclusão alcança a conta e os dados que você deu ao app: CPF, e-mail, telefone, o resultado
					da confirmação de identidade e os documentos enviados.
				</p>
				<p>
					Alguns dados podem ser mantidos por obrigação legal, como os de uma compra em andamento, de um
					processo na Caixa ou de um contrato. A equipe explica o que ficou e o porquê.
				</p>
			</article>
		</main>
	)
}
