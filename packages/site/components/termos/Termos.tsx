import { WHATSAPP } from '@/lib/conteudo'
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'

/**
 * Rascunho escrito na frente 3 da task 29 e aprovado pelo Gabriel. A versão `2026-11` (frente 4, decisão 8 e R6) traz a
 * confirmação de identidade pela Didit: a foto do documento e do rosto são dado sensível (LGPD, art. 11), processadas
 * fora do país (art. 33). Texto liberado pelo Gabriel em 20/10. Mudou o texto, muda o `TERMOS_VIGENTES` na API.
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
				<li>
					Levar o seu interesse num imóvel e os seus documentos ao corretor e ao correspondente bancário da
					DW.
				</li>
			</ul>

			<h2>Confirmação de identidade</h2>
			<p>
				Para confirmar que é você, o app pede uma foto do seu documento (RG ou carteira de motorista) e uma do
				seu rosto. Essas fotos e o seu CPF, para conferir com o número do documento, servem só para isso.
			</p>
			<p>
				Quem faz a conferência é a Didit, empresa da Espanha, na União Europeia. Assim que sai o resultado, a
				Didit apaga a verificação e o seu cadastro nela. Se algo falhar nessa hora, a Didit apaga tudo em no
				máximo um mês. A DW guarda só a cópia do seu documento, junto dos seus outros documentos, e nunca a
				foto do seu rosto.
			</p>
			<p>
				Por ser dado sensível, a foto do rosto tem uma autorização à parte, pedida na tela da confirmação de
				identidade. Sem ela, a confirmação não começa.
			</p>

			<h2>Com quem compartilhamos</h2>
			<p>
				Com a equipe da DW que cuida da sua compra, o corretor e o correspondente bancário, e com a Didit, só
				para a confirmação de identidade. Não vendemos os seus dados, e ninguém além dessas pessoas e da Didit
				os recebe.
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
