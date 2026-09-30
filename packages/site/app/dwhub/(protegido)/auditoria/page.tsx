'use client'

import { Suspense } from 'react'
import { AuditoriaConectada } from '@/components/hub/gerente/conectadas/AuditoriaConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

export default function AuditoriaPage() {
	return (
		// os filtros da barra moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE']} pagina="Auditoria">
				{iniciais => <AuditoriaConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
