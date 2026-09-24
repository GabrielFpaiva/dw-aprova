'use client'

import { useParams, useRouter } from 'next/navigation'
import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { PedidoDoTitularConectada } from '@/components/hub/admin/conectadas/PedidoDoTitularConectada'

export default function PedidoDoTitularPage() {
	const { id } = useParams<{ id: string }>()
	const router = useRouter()
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Pedido do titular">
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
