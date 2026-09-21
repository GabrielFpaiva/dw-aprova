'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { FinanciamentosConectada } from '@/components/hub/admin/conectadas/FinanciamentosConectada'

export default function FinanciamentosPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Financiamentos">
			{iniciais => <FinanciamentosConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
