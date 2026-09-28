/**
 * Produção é só onde a Vercel diz `production`. A prévia (`preview`), o local (a variável vem
 * vazia) e qualquer outro valor contam como ambiente da equipe: é lá que a G06 mostra a task.
 */
export function ehProducao(ambiente: string | undefined = process.env.NEXT_PUBLIC_VERCEL_ENV): boolean {
	return ambiente === 'production'
}
