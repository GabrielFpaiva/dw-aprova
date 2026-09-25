import type { IdDaPendencia } from './pendencias'

/** Busca com `aoMudar` filtra; sem ele, o campo leva à pendência (a das listas, por padrão). */
export function acaoDaBusca(p: {
	aoMudar?: (v: string) => void
	pendencia?: IdDaPendencia
}): { tipo: 'filtra' } | { tipo: 'pendente'; id: IdDaPendencia } {
	if (p.aoMudar) return { tipo: 'filtra' }
	return { tipo: 'pendente', id: p.pendencia ?? 'busca-nas-listas' }
}
