import { Barra } from '@/components/hero/Barra'
import { Capa } from '@/components/hero/Capa'
import { CarrosselImoveis } from '@/components/hero/CarrosselImoveis'
import { buscarImoveis } from '@/lib/vitrine'

/**
 * Home: uma tela só, sem rolagem acima de 820×760 — o carrossel de empreendimentos incluído.
 * As demais seções são rotas próprias — ver a spec, divergência 3.
 *
 * Sem botão flutuante do WhatsApp: a barra e a dobra já levam à conversa, e cada card abre a
 * conversa sobre o próprio imóvel. Um terceiro atalho igual só cobria o card da direita.
 *
 * Os cards vêm da vitrine da API (só o publicado), relida a cada 5 minutos; sem ela, do conteúdo
 * fixo (`lib/vitrine.ts`, task 74).
 */
export default async function Home() {
	const imoveis = await buscarImoveis()
	return <Capa barra={<Barra />} carrossel={<CarrosselImoveis imoveis={imoveis} />} />
}
