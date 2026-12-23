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
 * O aviso de lead aberto no modo corretor chega aqui, e o aceite dele mora na B02. Só o `?lead=` vai junto: o do aviso
 * do envio abre a folha daquele lead (task 130.7), e sem ele subiria o envio que vence antes. Os filtros da Lista da
 * Gerente (estado, triagem) não valem na B02 e ficam.
 */
function ParaOsLeadsDoCorretor() {
	const router = useRouter()
	const lead = useSearchParams().get('lead')
	useEffect(
		() => router.replace(lead ? `/dwhub/leads?lead=${encodeURIComponent(lead)}` : '/dwhub/leads'),
		[router, lead],
	)
	return null
}
