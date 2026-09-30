'use client'

import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { NovoClienteConectada } from '@/components/hub/gerente/conectadas/NovoClienteConectada'

/**
 * B14: criar novo cliente. O do corretor nasce na carteira dele; o do Gerente vai para o corretor com
 * menos clientes em atendimento (revisão de 28/09).
 */
export default function NovoClientePage() {
	return (
		<ExigePapel papeis={['CORRETOR', 'GERENTE']} pagina="Novo cliente">
			{(iniciais, perfil) => (
				<NovoClienteConectada iniciais={iniciais} doGerente={perfil.papel === 'GERENTE'} />
			)}
		</ExigePapel>
	)
}
