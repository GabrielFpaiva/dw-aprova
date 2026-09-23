'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { PedidosDoTitularConectada } from '@/components/hub/admin/conectadas/PedidosDoTitularConectada'

export default function PedidosDoTitularPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Pedidos do titular">
			{iniciais => <PedidosDoTitularConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
