'use client'

import { Suspense } from 'react'
import { DesempenhoConectada } from '@/components/hub/gerente/conectadas/DesempenhoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** Metas e desempenho dos corretores (task 73): só o Gerente, pelo menu do avatar. */
export default function DesempenhoPage() {
	return (
		// o mês mora na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE']} pagina="Metas e desempenho">
				{iniciais => <DesempenhoConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
