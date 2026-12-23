'use client'

import { useParams } from 'next/navigation'
import { ProcessoCorrespondenteConectada } from '@/components/hub/correspondente/conectadas/ProcessoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/**
 * C02 · Processo Caixa. A versão do admin (A08) saiu; desde 21/12 (pedido da Jhulyenne) a gerente abre a mesma C02,
 * com o menu dela, o "Avançar para…" e o "Voltar para…" e o que ela faz no lugar do corretor e do correspondente.
 */
export default function ProcessoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRESPONDENTE', 'GERENTE']} pagina="Financiamentos">
			{(iniciais, perfil) => (
				<ProcessoCorrespondenteConectada id={id} iniciais={iniciais} daGerente={perfil.papel === 'GERENTE'} />
			)}
		</ExigePapel>
	)
}
