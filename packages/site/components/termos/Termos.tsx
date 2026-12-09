import { WHATSAPP } from '@/lib/conteudo'
import { MESES_DE_GUARDA } from '../../../api/src/atendimento/objects/guarda'
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'

/**
 * Rascunho escrito na frente 3 da task 29 e aprovado pelo Gabriel. A versão `2026-11` trazia a identidade pela Didit; a
 * `2026-12` (spec de 17/11) a confere no celular: a foto do rosto (dado sensível, LGPD art. 11) não sai do aparelho, e
 * não há empresa de fora nem dado fora do país. A `2026-12.2` (08/12) traz a conversa com a Duda e quem hospeda o sistema,
 * que a anterior omitia; o rosto ficou igual (`TERMOS_DO_ROSTO`). A DW aprova este texto antes do merge. Mudou o texto, muda o
 * `TERMOS_VIGENTES` na API.
 *
 * A página não tem foto de capa: o sentinela no fim do título (`data-fim-da-capa`) dá à barra o fundo branco
 * quando o título passa por baixo dela, como o fim da capa faz nas outras rotas.
 */
export function Termos() {
	return (
		<article className="termos" data-versao={TERMOS_VIGENTES}>
			<header className="termos-topo">
				<h1>Termos de uso e privacidade do app</h1>
				<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
			</header>
			<p>
				Estes termos valem para o aplicativo da DW Imóveis JP. Ao tocar em “Autorizo” na tela de autorização,
				você concorda com o que está escrito aqui.
			</p>

			<h2>Que dados pedimos</h2>
			<p>
				O seu CPF e o seu e-mail. Se você já é cliente da DW, usamos também o telefone que o seu corretor
				cadastrou. Na confirmação de identidade, a foto do seu documento e do seu rosto. Para a pré-aprovação
				e a compra, os documentos que você manda pelo app, como o contracheque, o extrato bancário e o
				comprovante de residência.
			</p>

			<h2>Para que servem</h2>
			<ul>
				<li>Confirmar que é você, com um código mandado para o seu e-mail.</li>
				<li>Confirmar a sua identidade pelo documento e pelo rosto, antes da pré-aprovação.</li>
				<li>Mostrar os imóveis da DW.</li>
				<li>Responder as suas dúvidas na conversa com a Duda, se você quiser usá-la.</li>
				<li>
					Levar o seu interesse num imóvel e os seus documentos ao corretor e ao correspondente bancário da
					DW.
				</li>
			</ul>

			<h2>Confirmação de identidade</h2>
			<p>
				Na confirmação de identidade, você tira uma foto do seu documento (RG ou carteira de motorista) e uma
				do seu rosto. A comparação é feita no seu próprio celular. A foto do seu rosto não sai do celular:
				para a DW vão só o resultado da comparação, com as notas que o celular deu, e a foto do documento, que
				fica com os outros documentos da sua compra.
			</p>
			<p>
				Por ser dado sensível, a foto do rosto tem uma autorização à parte, pedida na tela da confirmação de
				identidade. Sem ela, a confirmação não começa.
			</p>

			<h2>Conversa com a Duda</h2>
			<p>
				A Duda é uma assistente de inteligência artificial que tira dúvidas sobre os imóveis e sobre a compra.
				Usar é opcional, e ela pede a sua autorização antes da primeira mensagem. Para responder, as suas
				mensagens vão para a Anthropic, uma empresa dos Estados Unidos. Elas ficam guardadas no sistema da DW
				por {MESES_DE_GUARDA} meses.
			</p>
			<p>
				A conversa não fica ligada ao seu cadastro: a Duda não vê o seu CPF, os seus documentos nem a sua
				compra. Os detalhes estão na <a href="/privacidade">página de privacidade</a>.
			</p>

			<h2>Com quem compartilhamos</h2>
			<p>
				Com a equipe da DW que cuida da sua compra, o corretor e o correspondente bancário. Não vendemos os
				seus dados.
			</p>
			<p>
				Para o app funcionar, os dados também passam pelas empresas que hospedam o sistema da DW: a Supabase,
				com o banco de dados em São Paulo, a Render, com servidores nos Estados Unidos, a Resend, que entrega
				os e-mails com o código, e o Google, que entrega as notificações no celular. A Anthropic recebe só as
				mensagens da conversa com a Duda, se você a usar.
			</p>

			<h2>Por quanto tempo guardamos</h2>
			<p>
				Enquanto você for cliente da DW e pelo tempo que a lei exigir depois disso. O código do e-mail vale 10
				minutos, e o acesso ao app vence depois de 30 dias sem uso.
			</p>

			<h2>Como pedir a exclusão</h2>
			<p>
				Fale com a DW pelo <a href={WHATSAPP}>WhatsApp</a> e peça para apagar os seus dados. Respondemos em
				até 15 dias.
			</p>

			<p className="termos-versao">Versão {TERMOS_VIGENTES}</p>
		</article>
	)
}
