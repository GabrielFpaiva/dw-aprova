'use client'

import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { NovoClienteConectada } from '@/components/hub/dono/conectadas/NovoClienteConectada'

/**
 * B14: criar novo cliente. O do corretor nasce na carteira dele; o do Dono vai para o corretor com
 * menos clientes em atendimento (revisão de 28/09).
 */
export default function NovoClientePage() {
	return (
		<ExigePapel papeis={['CORRETOR', 'DONO']} pagina="Novo cliente">
			{(iniciais, perfil) => <NovoClienteConectada iniciais={iniciais} doDono={perfil.papel === 'DONO'} />}
		</ExigePapel>
	)
}
