/** A API grava o e-mail do convite em minúsculas (`EmailSchema`): o Supabase trata as caixas como a mesma conta. */
export function mesmoEmail(digitado: string, doConvite: string): boolean {
	return digitado.trim().toLowerCase() === doConvite.trim().toLowerCase()
}
