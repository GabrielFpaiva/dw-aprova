import { conversaNoWhatsapp, type Imovel, WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { CardImovel } from './CardImovel'
import { DoisTons } from './DoisTons'

/**
 * A vitrine do FIND, numa grade só: com três empreendimentos, separar por bairro deixaria uma
 * fileira com um card. O carrossel automático saiu junto com a home de uma tela.
 */
export function Empreendimentos({ imoveis }: { imoveis: Imovel[] }) {
	const { titulo, acao } = HOME.empreendimentos
	return (
		<section className="lp-secao lp-revela" aria-labelledby="empreendimentos-titulo">
			<div className="lp-cabeca">
				<DoisTons texto={titulo} id="empreendimentos-titulo" />
				<a
					className="lp-mais"
					href={conversaNoWhatsapp(WHATSAPP, 'Olá! Quero conhecer os empreendimentos.')}
					target="_blank"
					rel="noopener"
				>
					{acao} <span aria-hidden="true">→</span>
				</a>
			</div>
			<ul className="lp-grade">
				{imoveis.map(imovel => (
					<CardImovel key={imovel.id} imovel={imovel} />
				))}
			</ul>
		</section>
	)
}
