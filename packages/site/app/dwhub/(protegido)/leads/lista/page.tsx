'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { LeadsDoGerenteConectada } from '@/components/hub/gerente/conectadas/LeadsConectada'

/** A02 · a Lista de leads da Gerente, no endereço dela (task 130.1): `/dwhub/leads` passa a ser a esteira. */
export default function ListaDeLeadsPage() {
	return (
		// os filtros moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Leads">
				{(iniciais, perfil) =>
					perfil.papel === 'GERENTE' ? (
						<LeadsDoGerenteConectada iniciais={iniciais} />
					) : (
						<ParaOsLeadsDoCorretor />
					)
				}
			</ExigePapel>
		</Suspense>
	)
}

/**
 * O aviso de lead aberto no modo corretor chega aqui, e o aceite dele mora na B02. A query vai junto: o `?lead=` do
 * aviso do envio abre a folha daquele lead (task 130.7), e sem ele subiria o envio que vence antes.
 */
function ParaOsLeadsDoCorretor() {
	const router = useRouter()
	const query = useSearchParams().toString()
	useEffect(() => router.replace(query ? `/dwhub/leads?${query}` : '/dwhub/leads'), [router, query])
	return null
}
