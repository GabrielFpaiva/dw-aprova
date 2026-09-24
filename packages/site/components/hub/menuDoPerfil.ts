import { Bell, ShieldUser } from 'lucide-react'
import type { Perfil } from '@/lib/hub/perfil'
import { QUEM_ATENDE_O_TITULAR } from './admin/rotulosDoPedido'
import type { ItemDoMenuDePerfil } from './MenuDePerfil'

/** "Pedidos do titular" no menu do avatar (G · Menu do perfil, cjkut): fora da navbar, só para quem atende. */
export const PEDIDOS_DO_TITULAR: ItemDoMenuDePerfil = {
	rotulo: 'Pedidos do titular',
	href: '/dwhub/pedidos-do-titular',
	icone: ShieldUser,
}

/** "Alertas por e-mail" (G04, ANxCt): de todo papel interno, porque cada um escolhe os seus. */
export const ALERTAS_POR_EMAIL: ItemDoMenuDePerfil = {
	rotulo: 'Alertas por e-mail',
	href: '/dwhub/alertas',
	icone: Bell,
}

/** Os destinos que cada papel ganha no menu do avatar. */
export function itensDoMenuDePerfil(papel: Perfil['papel']): ItemDoMenuDePerfil[] {
	return [
		...((QUEM_ATENDE_O_TITULAR as string[]).includes(papel) ? [PEDIDOS_DO_TITULAR] : []),
		ALERTAS_POR_EMAIL,
	]
}
