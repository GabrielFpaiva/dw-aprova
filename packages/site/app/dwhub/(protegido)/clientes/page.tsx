'use client'

import { Suspense } from 'react'
import { ClientesDoCorretorConectada } from '@/components/hub/corretor/conectadas/ClientesConectada'
import { ClientesConectada } from '@/components/hub/gerente/conectadas/ClientesConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** A carteira guarda aba, filtro e busca na URL (`useSearchParams`): a página embrulha em `Suspense`. */
export default function ClientesPage() {
	return (
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE', 'CORRESPONDENTE', 'CORRETOR']} pagina="Clientes">
				{(iniciais, perfil) =>
					perfil.papel === 'CORRETOR' ? (
						<ClientesDoCorretorConectada iniciais={iniciais} />
					) : (
						<ClientesConectada iniciais={iniciais} papel={perfil.papel} />
					)
				}
			</ExigePapel>
		</Suspense>
	)
}
