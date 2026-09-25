import type { IdDaPendencia } from './pendencias'

/** Busca com `aoMudar` filtra; sem ele, o campo leva à pendência (a das listas, por padrão). */
export function acaoDaBusca(p: {
	aoMudar?: (v: string) => void
	pendencia?: IdDaPendencia
}): { tipo: 'filtra' } | { tipo: 'pendente'; id: IdDaPendencia } {
	if (p.aoMudar) return { tipo: 'filtra' }
	return { tipo: 'pendente', id: p.pendencia ?? 'busca-nas-listas' }
}

/**
 * A busca pendente só ativa em gesto deliberado: Enter ou o começo de digitação (uma tecla
 * imprimível), nunca em Tab/Shift/atalho — quem navega por teclado não pode ser levado para
 * fora da tela só de passar o foco pelo campo.
 */
export function teclaAtivaBusca(evento: {
	key: string
	ctrlKey: boolean
	metaKey: boolean
	altKey: boolean
}): boolean {
	if (evento.ctrlKey || evento.metaKey || evento.altKey) return false
	return evento.key === 'Enter' || evento.key.length === 1
}
