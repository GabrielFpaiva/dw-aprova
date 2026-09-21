'use client'

import { VisaoGeralConectada } from '@/components/hub/admin/conectadas/VisaoGeralConectada'
import { usePerfil } from '@/lib/hub/perfil'
import { PortaProvisoria } from './PortaProvisoria'

/**
 * Raiz do Hub. O administrador geral cai na A01; os outros papéis ficam na porta provisória
 * até as telas deles (B01, C01) existirem. O guard do layout já garantiu sessão com MFA.
 */
export default function DwHubPage() {
	const { perfil, carregando, iniciais } = usePerfil()
	if (carregando) return null
	if (perfil?.papel === 'ADMIN_GERAL') return <VisaoGeralConectada iniciais={iniciais} />
	return <PortaProvisoria />
}
