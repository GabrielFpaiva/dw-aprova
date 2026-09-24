'use client'

import { useParams, useRouter } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { PedidoDoTitularConectada } from '@/components/hub/admin/conectadas/PedidoDoTitularConectada'
import { QUEM_ATENDE_O_TITULAR } from '@/components/hub/admin/rotulosDoPedido'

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
