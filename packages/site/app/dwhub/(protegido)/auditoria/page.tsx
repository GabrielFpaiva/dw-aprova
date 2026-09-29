'use client'

import { Suspense } from 'react'
import { AuditoriaConectada } from '@/components/hub/dono/conectadas/AuditoriaConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'

export default function AuditoriaPage() {
	return (
		// os filtros da barra moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['DONO']} pagina="Auditoria">
				{iniciais => <AuditoriaConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
