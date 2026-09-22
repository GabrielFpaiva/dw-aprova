'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { FinanciamentosConectada } from '@/components/hub/admin/conectadas/FinanciamentosConectada'

export default function FinanciamentosPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRESPONDENTE']} pagina="Financiamentos">
			{(iniciais, perfil) => <FinanciamentosConectada iniciais={iniciais} papel={perfil.papel} />}
		</ExigePapel>
	)
}
