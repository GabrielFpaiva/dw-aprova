'use client'

import { VisaoGeralConectada } from '@/components/hub/admin/conectadas/VisaoGeralConectada'
import { VisaoGeralCorrespondenteConectada } from '@/components/hub/correspondente/conectadas/VisaoGeralConectada'
import { VisaoGeralCorretorConectada } from '@/components/hub/corretor/conectadas/VisaoGeralConectada'
import { usePerfil } from '@/lib/hub/perfil'
import { PortaProvisoria } from './PortaProvisoria'

/**
 * Raiz do Hub. O administrador geral cai na A01, o correspondente na C01, o corretor na B01; os
 * outros papéis ficam na porta provisória. O guard do layout já garantiu sessão com MFA.
 */
export default function DwHubPage() {
	const { perfil, carregando, iniciais } = usePerfil()
	if (carregando) return null
	if (perfil?.papel === 'ADMIN_GERAL') return <VisaoGeralConectada iniciais={iniciais} />
	if (perfil?.papel === 'CORRESPONDENTE')
		return <VisaoGeralCorrespondenteConectada iniciais={iniciais} nome={perfil.nome} />
	if (perfil?.papel === 'CORRETOR')
		return <VisaoGeralCorretorConectada iniciais={iniciais} nome={perfil.nome} />
	return <PortaProvisoria />
}
