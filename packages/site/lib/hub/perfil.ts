'use client'

import { useLeitura } from './api'
import { iniciais } from './formatar'

export interface Perfil {
	id: string
	nome: string
	papel: 'CORRETOR' | 'CORRESPONDENTE' | 'ADMIN_IMOVEIS' | 'ADMIN_GERAL'
}

/** Quem está no Hub (`GET /equipe/me`) e as iniciais da navbar. */
export function usePerfil() {
	const leitura = useLeitura<Perfil>('/equipe/me')
	return {
		perfil: leitura.estado === 'pronta' ? leitura.dados : null,
		carregando: leitura.estado === 'carregando',
		iniciais: leitura.estado === 'pronta' ? iniciais(leitura.dados.nome) : '',
	}
}
