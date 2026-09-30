'use client'

import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { ListaDoQueFaltaConectada } from '@/components/hub/perfil/conectadas/EmConstrucaoConectada'

/** G06.1 · O que falta construir: fora do menu, só pelo endereço (e só fora de produção). */
export default function OQueFaltaPage() {
	return (
		<ExigePapel papeis={['CORRETOR', 'CORRESPONDENTE', 'GERENTE']} pagina="O que falta construir">
			{(iniciais, perfil) => <ListaDoQueFaltaConectada iniciais={iniciais} papel={perfil.papel} />}
		</ExigePapel>
	)
}
