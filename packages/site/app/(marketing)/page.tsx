import { Barra } from '@/components/hero/Barra'
import { Capa } from '@/components/hero/Capa'
import { FaixaParceiras } from '@/components/hero/FaixaParceiras'
import { MarcaWhatsApp } from '@/components/hero/icones'
import { PilhaImoveis } from '@/components/hero/PilhaImoveis'
import { WHATSAPP } from '@/lib/conteudo'

/**
 * Home: uma tela só, sem rolagem acima de 820×760.
 * As demais seções são rotas próprias — ver a spec, divergência 3.
 */
export default function Home() {
	return (
		<>
			<Capa barra={<Barra />} pilha={<PilhaImoveis />} rodape={<FaixaParceiras />} />
			<a className="zap" href={WHATSAPP} aria-label="Falar conosco no WhatsApp">
				<MarcaWhatsApp tamanho={62} />
			</a>
		</>
	)
}
