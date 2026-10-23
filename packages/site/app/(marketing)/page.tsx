import { Barra } from '@/components/hero/Barra'
import { AcessoAoApp } from '@/components/landing/AcessoAoApp'
import { Depoimentos } from '@/components/landing/Depoimentos'
import { DuvidasDaHome } from '@/components/landing/DuvidasDaHome'
import { Empreendimentos } from '@/components/landing/Empreendimentos'
import { Fecho } from '@/components/landing/Fecho'
import { Hero } from '@/components/landing/Hero'
import { Passos } from '@/components/landing/Passos'
import { PorQue } from '@/components/landing/PorQue'
import { QuemAtende } from '@/components/landing/QuemAtende'
import { VideoDeLancamento } from '@/components/landing/VideoDeLancamento'
import { capturaLigada } from '@/lib/captura'
import { buscarImoveis } from '@/lib/vitrine'

/**
 * Home longa no ritmo do FIND (spec 2026-10-06), que substitui a home de uma tela só
 * ("divergência 3"). Cada seção resume uma rota e leva a ela pelo "ver mais"; a barra continua
 * levando às rotas, com a troca de página de sempre.
 *
 * Sem botão flutuante do WhatsApp: o hero, os passos e o fecho já levam à conversa, e cada card
 * abre a conversa sobre o próprio imóvel.
 *
 * Os cards vêm da vitrine da API (só o publicado), relida a cada 5 minutos; sem ela, do conteúdo
 * fixo (`lib/vitrine.ts`, task 74).
 *
 * A barra é a branca (`tom="escuro"`): a home abre numa foto com véu navy, como as internas.
 */
export default async function Home() {
	const imoveis = await buscarImoveis()
	return (
		<main className="lp lp-casa">
			<div className="lp-barra">
				<Barra tom="escuro" />
			</div>
			<Hero />
			<AcessoAoApp captura={capturaLigada()} />
			<PorQue />
			<Empreendimentos imoveis={imoveis} />
			<Passos />
			<QuemAtende />
			<Depoimentos />
			<DuvidasDaHome />
			<Fecho />
			<VideoDeLancamento />
		</main>
	)
}
