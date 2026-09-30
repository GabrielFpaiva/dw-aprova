'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { PedidosDoTitularConectada } from '@/components/hub/gerente/conectadas/PedidosDoTitularConectada'
import { QUEM_ATENDE_O_TITULAR } from '@/components/hub/gerente/rotulosDoPedido'

/** `?registrar=1` abre a fila já com o A15.1 — é por onde o "Registrar pedido" da A16 volta. */
function Tela() {
	const registrar = useSearchParams().get('registrar') === '1'
	return (
		<ExigePapel papeis={QUEM_ATENDE_O_TITULAR} pagina="Pedidos do titular">
			{iniciais => <PedidosDoTitularConectada iniciais={iniciais} registrar={registrar} />}
		</ExigePapel>
	)
}

export default function PedidosDoTitularPage() {
	return (
		<Suspense fallback={null}>
			<Tela />
		</Suspense>
	)
}
