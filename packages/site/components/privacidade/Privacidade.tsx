import { WHATSAPP } from '@/lib/conteudo'
import { MESES_DE_GUARDA } from '../../../api/src/atendimento/objects/guarda'

/**
 * O que acontece com os dados de quem conversa com a DW pelo Direct (atendimento no Instagram, entrega 6). Separada dos
 * `/termos` do app, que têm versão e aceite. Só afirma o que o código faz: quem mudar o que a Duda guarda, para quem manda ou
 * quando apaga muda este texto junto. O prazo vem da API, da mesma constante que a rotina usa. Mesmo molde da página dos
 * termos: sem foto de capa, com o sentinela no título.
 */
export function Privacidade() {
	return (
		<article className="termos">
			<header className="termos-topo">
				<h1>Privacidade no atendimento pelo Instagram</h1>
				<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
			</header>
			<p>
				Esta página vale para quem conversa com a DW Imóveis pelo Direct do Instagram, no perfil @dwimoveisjp.
				O aplicativo da DW tem um texto próprio, nos <a href="/termos">termos do app</a>.
			</p>
			<p>Responsável pelos dados: DW IMOVEIS LTDA, CNPJ 63.428.505/0001-71, João Pessoa (PB).</p>

			<h2>Quem responde você</h2>
			<p>
				Quem começa o atendimento é a Duda, a assistente da DW. Ela é automática: as respostas são escritas
				por inteligência artificial. Você pode pedir para falar com uma pessoa da equipe quando quiser.
			</p>

			<h2>Que dados guardamos</h2>
			<ul>
				<li>As mensagens de texto da conversa, as suas e as da DW.</li>
				<li>
					Se você mandar foto, áudio ou vídeo, guardamos só a informação de que mandou. O arquivo não é
					copiado para o sistema da DW.
				</li>
				<li>O número que o Instagram usa para identificar a sua conta na conversa com a DW.</li>
				<li>O anúncio que trouxe você, se você veio por um.</li>
				<li>
					O que você contar sobre a compra: a renda da família, se tem carteira assinada, se tem FGTS, se tem
					restrição no nome, o que procura, o seu nome e o seu WhatsApp.
				</li>
			</ul>

			<h2>Para que servem</h2>
			<p>
				Para tirar as suas dúvidas sobre os imóveis e passar você a um corretor da DW, que chama no WhatsApp.
				Usamos esses dados porque você procurou a DW antes de uma possível compra (artigo 7º, inciso V, da Lei
				Geral de Proteção de Dados).
			</p>

			<h2>Quem recebe</h2>
			<ul>
				<li>
					A equipe da DW. Quando a Duda passa você a um corretor, ou à equipe depois de você dar o nome e o
					WhatsApp, a equipe recebe o seu nome, o seu WhatsApp, o anúncio e um resumo do que você contou.
					Quando ela chama uma pessoa da equipe, o responsável pelo atendimento recebe um e-mail com o seu
					nome e o seu perfil no Instagram.
				</li>
				<li>A Meta, dona do Instagram, por onde as mensagens passam.</li>
				<li>
					A Anthropic, empresa de inteligência artificial que fica fora do Brasil. Para escrever as respostas,
					ela recebe as mensagens da conversa, o que você contou sobre a compra e o nome do anúncio que trouxe
					você.
				</li>
				<li>
					As empresas que hospedam o sistema da DW: a Supabase, com o banco de dados em São Paulo, a Render,
					com servidores nos Estados Unidos, e a Resend, que entrega os nossos e-mails.
				</li>
			</ul>

			<h2>Por quanto tempo guardamos</h2>
			<p>
				Cada mensagem fica guardada por {MESES_DE_GUARDA} meses. Depois disso, uma rotina diária a apaga do
				sistema da DW. Quando a última mensagem sai, o resto da conversa sai junto: o que você contou sobre a
				compra, o seu nome, o seu WhatsApp, o anúncio e o número da sua conta no Instagram.
			</p>
			<p>
				Se a Duda passou você a um corretor, ou à equipe depois de você dar o nome e o WhatsApp, o cadastro
				que a equipe usa para falar com você, com o seu nome, o seu WhatsApp e o resumo do que você contou,
				continua. Hoje ele não tem prazo para sair.
			</p>

			<h2>Como pedir a exclusão</h2>
			<p>
				Fale com a DW pelo <a href={WHATSAPP}>WhatsApp</a> ou pelo próprio Direct e peça para apagar os seus
				dados. A equipe confirma que o pedido é seu, analisa e responde em até 15 dias. Quando o pedido é
				atendido, a conversa ligada ao seu cadastro é apagada do sistema da DW.
			</p>
			<p>
				O cadastro que a equipe usa não é apagado junto com ela. A resposta da equipe diz o que ficou guardado
				e por quê. As mensagens que estão no Instagram seguem as regras da Meta.
			</p>

			<p className="termos-versao">Atualizada em dezembro de 2026</p>
		</article>
	)
}
