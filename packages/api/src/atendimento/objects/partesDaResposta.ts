const MAXIMO_DE_PARTES = 3

/**
 * Parágrafo vira mensagem própria no Direct; o que passar de três vai junto na última (o `humanizar.ts` da Larissa). O
 * histórico marca a fala da equipe com "(equipe) ": o modelo às vezes copia, e isso não vai à pessoa.
 */
export function partesDaResposta(texto: string): string[] {
	const partes = texto
		.replace(/^[ \t]*\(equipe\)[ \t]*/gm, '')
		.split(/\n\s*\n/)
		.map(parte => parte.trim())
		.filter(Boolean)
	if (partes.length <= MAXIMO_DE_PARTES) return partes
	return [...partes.slice(0, MAXIMO_DE_PARTES - 1), partes.slice(MAXIMO_DE_PARTES - 1).join('\n\n')]
}
