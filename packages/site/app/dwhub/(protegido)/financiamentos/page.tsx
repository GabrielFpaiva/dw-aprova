'use client'

import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { FinanciamentosConectada } from '@/components/hub/dono/conectadas/FinanciamentosConectada'

/** A07 na visão do correspondente. O Dono não tem a fila: o processo aparece dentro da negociação. */
export default function FinanciamentosPage() {
	return (
		<ExigePapel papeis={['CORRESPONDENTE']} pagina="Financiamentos">
			{iniciais => <FinanciamentosConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
