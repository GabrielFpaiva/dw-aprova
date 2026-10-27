import { Escalona } from '@/components/motion/Escalona'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { linksDoAcesso } from '@/lib/acessoAoApp'
import type { Imovel } from '@/lib/conteudo'
import { destaquesDaVitrine } from '@/lib/destaquesDaVitrine'
import { HOME } from '@/lib/home'
import { CardImovel } from './CardImovel'

/**
 * A vitrine do FIND, numa grade só: com três empreendimentos, separar por bairro deixaria uma
 * fileira com um card.
 *
 * O título entra linha a linha e os cards em cascata, subindo, cada foto abrindo pelo recorte
 * logo depois do próprio card (`landing.css`, "Empreendimentos em movimento").
 */
export function Empreendimentos({ imoveis }: { imoveis: Imovel[] }) {
	const { titulo } = HOME.empreendimentos
	const destaques = destaquesDaVitrine(imoveis)
	const links = linksDoAcesso()
	return (
		<section className="lp-secao" aria-labelledby="empreendimentos-titulo">
			<div className="lp-cabeca">
				<RevelaLinhas texto={titulo} className="lp-titulo" id="empreendimentos-titulo" />
				<a className="lp-mais" href={links.apk ?? links.web}>
					Baixar o app e ver todos <span aria-hidden="true">→</span>
				</a>
			</div>
			<Escalona como="ul" className="lp-grade">
				{destaques.map(imovel => (
					<CardImovel key={imovel.id} imovel={imovel} />
				))}
			</Escalona>
		</section>
	)
}
