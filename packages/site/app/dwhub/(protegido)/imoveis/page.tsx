'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { ImoveisConectada as ImoveisDoCorretorConectada } from '@/components/hub/corretor/conectadas/ImoveisConectada'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { ImoveisConectada } from '@/components/hub/dono/conectadas/ImoveisConectada'

/** `?cliente=` vem do detalhe do cliente: o corretor escolhe a unidade do interesse dele. */
function Tela() {
	const cliente = useSearchParams().get('cliente') ?? undefined
	return (
		<ExigePapel papeis={['DONO', 'CORRETOR']} pagina="Imóveis">
			{(iniciais, perfil) =>
				perfil.papel === 'CORRETOR' ? (
					<ImoveisDoCorretorConectada iniciais={iniciais} clienteId={cliente} />
				) : (
					<ImoveisConectada iniciais={iniciais} />
				)
			}
		</ExigePapel>
	)
}

export default function ImoveisPage() {
	return (
		<Suspense fallback={null}>
			<Tela />
		</Suspense>
	)
}
