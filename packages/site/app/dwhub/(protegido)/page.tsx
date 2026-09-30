'use client'

import { Suspense } from 'react'
import { VisaoGeralCorrespondenteConectada } from '@/components/hub/correspondente/conectadas/VisaoGeralConectada'
import { VisaoGeralCorretorConectada } from '@/components/hub/corretor/conectadas/VisaoGeralConectada'
import { VisaoGeralGerenteConectada } from '@/components/hub/gerente/conectadas/VisaoGeralConectada'
import { usePerfil } from '@/lib/hub/perfil'
import { PortaProvisoria } from './PortaProvisoria'

/**
 * Raiz do Hub. O Gerente cai na visão geral dele (D01), o correspondente na C01, o corretor na B01; os
 * outros papéis ficam na porta provisória. O guard do layout já garantiu sessão com MFA.
 */
export default function DwHubPage() {
	// os filtros das visões gerais moram na URL (`useSearchParams`)
	return (
		<Suspense fallback={null}>
			<VisaoGeralDoPapel />
		</Suspense>
	)
}

function VisaoGeralDoPapel() {
	const { perfil, carregando, iniciais } = usePerfil()
	if (carregando) return null
	if (perfil?.papel === 'GERENTE') return <VisaoGeralGerenteConectada iniciais={iniciais} />
	if (perfil?.papel === 'CORRESPONDENTE')
		return <VisaoGeralCorrespondenteConectada iniciais={iniciais} nome={perfil.nome} />
	if (perfil?.papel === 'CORRETOR')
		return <VisaoGeralCorretorConectada iniciais={iniciais} nome={perfil.nome} />
	return <PortaProvisoria />
}
