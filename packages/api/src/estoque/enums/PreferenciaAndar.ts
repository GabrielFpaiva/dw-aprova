/**
 * A preferência de andar do cliente (task 93, reunião de 08/10). Ninguém cadastra unidade: o cliente diz
 * só se prefere o térreo, um andar intermediário ou o último andar, e o valor vem do empreendimento.
 */
export enum PreferenciaAndar {
	TERREO = 'TERREO',
	INTERMEDIARIO = 'INTERMEDIARIO',
	ULTIMO = 'ULTIMO',
}

export const PREFERENCIAS_DE_ANDAR = Object.values(PreferenciaAndar) as [
	PreferenciaAndar,
	...PreferenciaAndar[],
]
