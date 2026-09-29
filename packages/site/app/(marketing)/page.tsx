import { Barra } from '@/components/hero/Barra'
import { Capa } from '@/components/hero/Capa'
import { CarrosselImoveis } from '@/components/hero/CarrosselImoveis'
import { MarcaWhatsApp } from '@/components/hero/icones'
import { WHATSAPP } from '@/lib/conteudo'

/**
 * Home: uma tela só, sem rolagem acima de 820×760 — o carrossel de empreendimentos incluído.
 * As demais seções são rotas próprias — ver a spec, divergência 3.
 */
export default function Home() {
	return (
		<>
			<Capa barra={<Barra />} carrossel={<CarrosselImoveis />} />
			<a className="zap" href={WHATSAPP} aria-label="Falar conosco no WhatsApp">
				<MarcaWhatsApp tamanho={62} />
			</a>
		</>
	)
}
