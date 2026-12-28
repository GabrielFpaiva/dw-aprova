import { WHATSAPP } from '@/lib/conteudo'
import { MESES_DE_GUARDA } from '../../../api/src/atendimento/objects/guarda'

/** Mudou o texto, muda a versão e a data no fim da página. Sem aceite: ninguém assina esta página, ao contrário dos termos. */
export const PRIVACIDADE_VIGENTE = '2026-12.7'

/** D-34: só o canal. Se um dia houver nome, ele entra na linha do contato, abaixo da empresa. */
const CONTATO_DE_PRIVACIDADE = 'suporte@dwimoveisjp.com.br'

/**
 * O que acontece com os dados de quem conversa com a DW pelo Direct (atendimento no Instagram, entrega 6) e pelo chat do site
 * (`2026-12-08-duda-no-site-e-no-app-design.md`). Separada dos
 * `/termos` do app, que têm versão e aceite. Só afirma o que o código faz: quem mudar o que a Duda guarda, para quem manda ou
 * quando apaga muda este texto junto. Os países vêm das páginas oficiais, lidas em 04/12/2026: privacy.claude.com (artigo
 * 7996890) e resend.com/docs/dashboard/domains/regions. O prazo vem da API, da mesma constante que a rotina usa. Mesmo molde da página dos
 * termos: sem foto de capa, com o sentinela no título.
 */
export function Privacidade() {
	return (
		<article className="termos" data-versao={PRIVACIDADE_VIGENTE}>
			<header className="termos-topo">
				<h1>Privacidade no Instagram e no chat da Duda</h1>
				<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
			</header>
			<p>
				Esta página vale para quem conversa com a DW Imóveis pelo Direct do Instagram, no perfil @dwimoveisjp,
				ou pelo chat da Duda, neste site e no aplicativo. O aplicativo da DW tem um texto próprio, nos{' '}
				<a href="/termos">termos do app</a>.
			</p>
			<p>Responsável pelos dados: DW IMOVEIS LTDA, CNPJ 63.428.505/0001-71, João Pessoa (PB).</p>
			<p>
				Contato para assuntos de privacidade:{' '}
				<a href={`mailto:${CONTATO_DE_PRIVACIDADE}`}>{CONTATO_DE_PRIVACIDADE}</a>.
			</p>

			<h2>Em resumo</h2>
			<ul>
				<li>
					Quem responde primeiro é a Duda, uma assistente de inteligência artificial. Você pode pedir uma
					pessoa da equipe.
				</li>
				<li>
					Guardamos a conversa e o que você contar sobre a compra, para tirar as suas dúvidas e passar você a
					um corretor.
				</li>
				<li>Esses dados passam por empresas fora do Brasil.</li>
				<li>
					Cada mensagem é apagada depois de {MESES_DE_GUARDA} meses. O cadastro que a equipe usa, se você
					tiver um e ainda não for cliente da DW, é apagado depois de {MESES_DE_GUARDA} meses sem contato, ou
					antes, se você pedir a exclusão.
				</li>
				<li>
					Você pode pedir cópia, correção ou exclusão dos seus dados por e-mail, pelo WhatsApp da DW ou pelo
					próprio Direct.
				</li>
			</ul>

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
				<li>
					O número que o Instagram usa para identificar a sua conta na conversa com a DW, e o nome e o @ do
					seu perfil.
				</li>
				<li>Se a Duda chamar uma pessoa da equipe, o motivo, em poucas palavras.</li>
				<li>O anúncio que trouxe você, se você veio por um.</li>
				<li>
					O que você contar sobre a compra: a renda da família, se tem carteira assinada, se tem FGTS, se tem
					restrição no nome, o que procura, o seu nome e o seu WhatsApp.
				</li>
			</ul>

			<h2>O que muda no chat</h2>
			<ul>
				<li>
					Você não precisa se identificar, e a Duda não pergunta a sua renda. No site, se quiser que a DW
					chame você, ela anota o seu nome, o seu WhatsApp e o que você contar.
				</li>
				<li>
					O seu navegador recebe um código que liga as suas mensagens à mesma conversa. O sistema da DW guarda
					só uma versão embaralhada dele, que não diz quem você é. No navegador, o código e a conversa ficam
					até você fechar a aba.
				</li>
				<li>
					No aplicativo, a conversa não fica ligada ao seu cadastro. A Duda não vê o seu CPF, os seus
					documentos nem a sua compra, e não anota o seu contato. A conversa sai do celular quando você fecha
					o aplicativo ou sai da conta.
				</li>
				<li>As mensagens do chat não passam pela Meta.</li>
				<li>
					Se você não deixou o seu nome e o seu WhatsApp, a conversa não fica ligada a ninguém, e a equipe não
					tem como encontrá-la para mandar uma cópia ou apagar antes do prazo. Ela é apagada sozinha depois de{' '}
					{MESES_DE_GUARDA} meses.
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
					nome e o seu perfil no Instagram, e as gerentes veem no sistema da DW o seu nome, o seu @ e o
					motivo.
				</li>
				<li>A Meta, dona do Instagram, por onde as mensagens passam.</li>
				<li>
					A Anthropic, empresa de inteligência artificial dos Estados Unidos. Para escrever as respostas, ela
					recebe as mensagens da conversa, o que você contou sobre a compra e o nome do anúncio que trouxe
					você.
				</li>
				<li>
					As empresas que hospedam o sistema da DW: a Supabase, com o banco de dados em São Paulo, a Render,
					com servidores nos Estados Unidos, e a Resend, que entrega os nossos e-mails.
				</li>
			</ul>

			<h2>Envio para fora do Brasil</h2>
			<p>
				Os dados da conversa passam por empresas fora do Brasil. O banco de dados fica em São Paulo, mas o
				sistema da DW roda nos servidores da Render, nos Estados Unidos. A Resend guarda nos Estados Unidos os
				e-mails que manda à equipe. A Anthropic guarda os dados nos Estados Unidos e pode processá-los também
				em países da Europa, da Ásia e na Austrália.
			</p>

			<h2>Por quanto tempo guardamos</h2>
			<p>
				Cada mensagem fica guardada por {MESES_DE_GUARDA} meses. Depois disso, uma rotina diária a apaga do
				sistema da DW. Quando a última mensagem sai, o resto da conversa sai junto: o que você contou sobre a
				compra, o seu nome, o seu WhatsApp, o anúncio e o número da sua conta no Instagram.
			</p>
			<p>
				Se a Duda passou você a um corretor, ou à equipe depois de você dar o nome e o WhatsApp, o cadastro
				que a equipe usa para falar com você, com o seu nome, o seu WhatsApp e o resumo do que você contou,
				continua. Se você ainda não é cliente da DW, ele é apagado depois de {MESES_DE_GUARDA} meses sem
				contato, com a conversa ligada a ele. Contato é uma mensagem sua ou da equipe na conversa, um cadastro
				novo seu, um pedido seu sobre os seus dados ou qualquer coisa que alguém da equipe faça no cadastro.
				Ele também é apagado antes, quando a equipe atende um pedido de exclusão seu.
			</p>

			<h2>Seus direitos</h2>
			<p>Pelos artigos 18 e 20 da Lei Geral de Proteção de Dados, você pode:</p>
			<ul>
				<li>saber se a DW trata dados seus;</li>
				<li>receber uma cópia deles;</li>
				<li>corrigir o que estiver errado ou desatualizado;</li>
				<li>pedir para apagar os seus dados;</li>
				<li>saber com quem a DW compartilhou os seus dados;</li>
				<li>se opor ao uso dos seus dados, se ele não seguir a lei;</li>
				<li>
					pedir que uma pessoa da equipe reveja uma decisão que a Duda tomou sozinha, como a de não passar
					você a um corretor;
				</li>
				<li>
					reclamar à <a href="https://www.gov.br/anpd">ANPD</a>, a Agência Nacional de Proteção de Dados.
				</li>
			</ul>
			<p>
				Para pedir, escreva para <a href={`mailto:${CONTATO_DE_PRIVACIDADE}`}>{CONTATO_DE_PRIVACIDADE}</a> ou
				fale com a DW pelo <a href={WHATSAPP}>WhatsApp</a> ou pelo próprio Direct. A equipe confirma que o
				pedido é seu. Se você tem cadastro com a equipe, ela responde em até 15 dias os pedidos de cópia,
				correção, exclusão e de saber com quem compartilhamos. O prazo para de contar enquanto ela espera algo
				de você. Os outros pedidos, e os de quem conversou e não tem cadastro, uma pessoa da equipe responde
				por onde você pediu.
			</p>
			<p>
				A cópia traz o cadastro que a equipe usa, com o resumo do que você contou, e a conversa ligada a ele:
				as mensagens que ainda estão guardadas, o que a Duda anotou, o anúncio, o número da sua conta no
				Instagram e o nome e o @ do seu perfil. No arquivo, os emojis aparecem como [emoji].
			</p>
			<p>
				{/* o `GUARDA_DA_COPIA_DIAS` da API: o enum importa aliases que o site não resolve, e o teste confere o número */}
				O arquivo da cópia fica no sistema da DW por 7 dias. Depois disso, uma rotina diária o apaga, mesmo
				que a conversa já tenha sido apagada antes.
			</p>

			<h2>Como pedir a exclusão</h2>
			<p>
				Peça por e-mail, pelo WhatsApp ou pelo Direct, como os outros pedidos. Quando o pedido é atendido, a
				conversa ligada ao seu cadastro é apagada do sistema da DW.
			</p>
			<p>
				Se você ainda não é cliente da DW, o cadastro que a equipe usa também é apagado, com o resumo do que
				você contou. Se você já é cliente, o cadastro não sai junto com a conversa: a equipe analisa o que
				pode ser apagado. Cliente, aqui, é quem já tem o CPF cadastrado na DW, pelo aplicativo ou pela equipe.
				Quem tem conta no aplicativo encontra os passos em <a href="/excluir-conta">Excluir a conta do app</a>
				.
			</p>
			<p>
				O registro do pedido e da resposta fica guardado, para mostrar que a DW respondeu. A resposta da
				equipe diz o que mais ficou e por quê. As mensagens que estão no Instagram seguem as regras da Meta.
			</p>

			<p className="termos-versao">Versão {PRIVACIDADE_VIGENTE}, de 28 de dezembro de 2026</p>
		</article>
	)
}
