import { WHATSAPP } from '@/lib/conteudo'
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'

/**
 * Rascunho escrito na frente 3 da task 29 e aprovado pelo Gabriel. Antes de abrir o app em produção, passa por
 * alguém da DW ou por um advogado (spec, decisão 7). Mudou o texto, muda o `TERMOS_VIGENTES` na API.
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
				cadastrou.
			</p>

			<h2>Para que servem</h2>
			<ul>
				<li>Confirmar que é você, com um código mandado para o seu e-mail.</li>
				<li>Mostrar os imóveis que combinam com o seu perfil.</li>
				<li>Levar o seu interesse num imóvel ao corretor e ao correspondente bancário da DW.</li>
			</ul>

			<h2>Com quem compartilhamos</h2>
			<p>
				Só com a equipe da DW que cuida da sua compra: o corretor e o correspondente bancário. Não vendemos
				nem repassamos os seus dados para mais ninguém.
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
