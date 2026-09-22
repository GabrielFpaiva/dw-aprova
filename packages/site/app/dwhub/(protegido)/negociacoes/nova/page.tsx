'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { NovaNegociacaoConectada } from '@/components/hub/corretor/conectadas/NovaNegociacaoConectada'

/** Quem inicia negociação é o corretor da carteira: `?cliente=` diz de quem. */
function Tela() {
	const cliente = useSearchParams().get('cliente') ?? ''
	return (
		<ExigePapel papeis={['CORRETOR']} pagina="Iniciar negociação">
			{iniciais => <NovaNegociacaoConectada iniciais={iniciais} clienteId={cliente} />}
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
