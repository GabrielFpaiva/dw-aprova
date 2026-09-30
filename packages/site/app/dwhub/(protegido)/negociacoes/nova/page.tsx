'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { NovaNegociacaoConectada } from '@/components/hub/corretor/conectadas/NovaNegociacaoConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** Quem inicia negociação é o corretor da carteira: `?cliente=` diz de quem, e `?interesse=` qual unidade. */
function Tela() {
	const busca = useSearchParams()
	const cliente = busca.get('cliente') ?? ''
	const interesse = busca.get('interesse')
	return (
		<ExigePapel papeis={['CORRETOR']} pagina="Iniciar negociação">
			{iniciais => (
				<NovaNegociacaoConectada iniciais={iniciais} clienteId={cliente} interesseId={interesse} />
			)}
		</ExigePapel>
	)
}

export default function NovaNegociacaoPage() {
	return (
		<Suspense fallback={null}>
			<Tela />
		</Suspense>
	)
}
