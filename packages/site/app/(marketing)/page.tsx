import { Barra } from '@/components/hero/Barra'
import { Capa } from '@/components/hero/Capa'
import { CarrosselImoveis } from '@/components/hero/CarrosselImoveis'

/**
 * Home: uma tela só, sem rolagem acima de 820×760 — o carrossel de empreendimentos incluído.
 * As demais seções são rotas próprias — ver a spec, divergência 3.
 *
 * Sem botão flutuante do WhatsApp: a barra e a dobra já levam à conversa, e cada card abre a
 * conversa sobre o próprio imóvel. Um terceiro atalho igual só cobria o card da direita.
 */
export default function Home() {
	return <Capa barra={<Barra />} carrossel={<CarrosselImoveis />} />
}
