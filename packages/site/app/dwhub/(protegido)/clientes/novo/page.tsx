'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { NovoClienteConectada } from '@/components/hub/admin/conectadas/NovoClienteConectada'

/** A14 (administrador) e B14 (corretor): criar novo cliente. */
export default function NovoClientePage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL', 'CORRETOR']} pagina="Novo cliente">
			{(iniciais, perfil) => (
				<NovoClienteConectada
					iniciais={iniciais}
					quem={perfil.papel === 'CORRETOR' ? 'CORRETOR' : 'ADMIN_GERAL'}
				/>
			)}
		</ExigePapel>
	)
}
