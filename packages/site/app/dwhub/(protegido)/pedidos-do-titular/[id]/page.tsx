'use client'

import { useParams, useRouter } from 'next/navigation'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { PedidoDoTitularConectada } from '@/components/hub/gerente/conectadas/PedidoDoTitularConectada'
import { QUEM_ATENDE_O_TITULAR } from '@/components/hub/gerente/rotulosDoPedido'

export default function PedidoDoTitularPage() {
	const { id } = useParams<{ id: string }>()
	const router = useRouter()
	return (
		<ExigePapel papeis={QUEM_ATENDE_O_TITULAR} pagina="Pedido do titular">
			{iniciais => (
				<PedidoDoTitularConectada
					id={id}
					iniciais={iniciais}
					aoRegistrar={() => router.push('/dwhub/pedidos-do-titular?registrar=1')}
				/>
			)}
		</ExigePapel>
	)
}
