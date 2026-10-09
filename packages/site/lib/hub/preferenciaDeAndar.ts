import { dinheiro } from './formatar'

/**
 * A preferência de andar do cliente (task 93, reunião de 08/10). Ninguém cadastra unidade: o cliente diz só
 * se prefere o térreo, um andar intermediário ou o último andar, e o valor vem do empreendimento. Os ids são
 * os do `PreferenciaAndar` da API.
 */
export const PREFERENCIAS_DE_ANDAR = [
	{ id: 'TERREO', rotulo: 'Térreo' },
	{ id: 'INTERMEDIARIO', rotulo: 'Andar intermediário' },
	{ id: 'ULTIMO', rotulo: 'Último andar' },
] as const

export type PreferenciaDeAndar = (typeof PREFERENCIAS_DE_ANDAR)[number]['id']

export function rotuloDaPreferencia(preferencia: string | null | undefined): string | null {
	return PREFERENCIAS_DE_ANDAR.find(p => p.id === preferencia)?.rotulo ?? null
}

/**
 * O imóvel do cliente numa linha: a unidade da negociação de antes ("T2 · 411"), que continua só para
 * leitura, ou a preferência da nova ("Térreo"). Sem nenhuma das duas (a API de antes lendo uma negociação
 * nova), um texto neutro em vez de "null · null".
 */
export function imovelDoCliente(imovel: {
	bloco?: string | null
	numero?: string | null
	preferenciaAndar?: string | null
}): string {
	if (imovel.bloco && imovel.numero) return `${imovel.bloco} · ${imovel.numero}`
	return rotuloDaPreferencia(imovel.preferenciaAndar) ?? 'Andar a combinar'
}

/**
 * Metragem, quartos e valor numa linha, só com o que existe: a negociação de antes tem tudo da unidade; a
 * nova (task 93) só o valor do empreendimento, e nem ele enquanto o Gerente não informa.
 */
export function detalheDoImovel(imovel: {
	metragem?: string | null
	quartos?: number | null
	valor?: string | null
}): string {
	const partes = [
		imovel.metragem ? `${Number(imovel.metragem)} m²` : null,
		imovel.quartos ? `${imovel.quartos} ${imovel.quartos === 1 ? 'quarto' : 'quartos'}` : null,
		imovel.valor ? dinheiro(imovel.valor) : null,
	].filter(Boolean)
	return partes.length > 0 ? partes.join(' · ') : 'Valor a informar'
}
