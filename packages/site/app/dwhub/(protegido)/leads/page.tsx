'use client'

import { Suspense } from 'react'
import { LeadsDoCorretorConectada } from '@/components/hub/corretor/conectadas/LeadsConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { LeadsDoGerenteConectada } from '@/components/hub/gerente/conectadas/LeadsConectada'

/**
 * B02 · Meus leads, do corretor; A02 · Leads para recuperar, do Gerente (task 53): a fila da imobiliária
 * inteira, só leitura. A mesma rota por papel, como `/dwhub/clientes` e `/dwhub/imoveis`.
 */
export default function LeadsPage() {
	return (
		// status, busca e os filtros do Gerente moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['CORRETOR', 'GERENTE']} pagina="Leads">
				{(iniciais, perfil) =>
					perfil.papel === 'GERENTE' ? (
						<LeadsDoGerenteConectada iniciais={iniciais} />
					) : (
						<LeadsDoCorretorConectada iniciais={iniciais} nome={perfil.nome} />
					)
				}
			</ExigePapel>
		</Suspense>
	)
}
