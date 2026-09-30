'use client'

import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { NovoClienteConectada } from '@/components/hub/gerente/conectadas/NovoClienteConectada'

/**
 * B14: criar novo cliente. O do corretor nasce na carteira dele; o do Gerente entra na fila de leads, sem
 * corretor, até a atribuição (task 60).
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
