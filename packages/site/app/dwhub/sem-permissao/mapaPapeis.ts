/**
 * Mesmos 4 papéis internos de `packages/api/src/shared/auth/Papel.ts` (`PAPEIS_INTERNOS`),
 * traduzidos para o texto que aparece na tela — "Administrador de imóveis" é o mesmo texto
 * do mock no doc visual (seção 4, tela 05).
 *
 * Não importamos o enum do pacote `api` diretamente: `packages/site` não depende de
 * `packages/api` em runtime (são dois deploys separados, um fala com o outro só por HTTP) —
 * então a lista de papéis é duplicada aqui, como string literal, e não como import.
 */
export const PAPEL_LEGIVEL: Record<string, string> = {
	CORRETOR: 'Corretor',
	CORRESPONDENTE: 'Correspondente',
	ADMIN_IMOVEIS: 'Administrador de imóveis',
	ADMIN_GERAL: 'Administrador geral',
}

export function papelLegivel(papel: string): string {
	return PAPEL_LEGIVEL[papel] ?? papel
}
