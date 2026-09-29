'use client'

import { Suspense } from 'react'
import { LeadsDoCorretorConectada } from '@/components/hub/corretor/conectadas/LeadsConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { LeadsDoDonoConectada } from '@/components/hub/dono/conectadas/LeadsConectada'

/**
 * B02 · Meus leads, do corretor; A02 · Leads para recuperar, do Dono (task 53): a fila da imobiliária
 * inteira, só leitura. A mesma rota por papel, como `/dwhub/clientes` e `/dwhub/imoveis`.
 */
export default function LeadsPage() {
	return (
		// status, busca e os filtros do Dono moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['CORRETOR', 'DONO']} pagina="Leads">
				{(iniciais, perfil) =>
					perfil.papel === 'DONO' ? (
						<LeadsDoDonoConectada iniciais={iniciais} />
					) : (
						<LeadsDoCorretorConectada iniciais={iniciais} nome={perfil.nome} />
					)
				}
			</ExigePapel>
		</Suspense>
	)
}
