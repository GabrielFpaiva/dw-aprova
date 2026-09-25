/**
 * Mesmos 3 papéis internos de `packages/api/src/shared/auth/Papel.ts` (`PAPEIS_INTERNOS`),
 * traduzidos para o texto que aparece na tela.
 *
 * Não importamos o enum do pacote `api` diretamente: `packages/site` não depende de
 * `packages/api` em runtime (são dois deploys separados, um fala com o outro só por HTTP) —
 * então a lista de papéis é duplicada aqui, como string literal, e não como import.
 */
export const PAPEL_LEGIVEL: Record<string, string> = {
	CORRETOR: 'Corretor',
	CORRESPONDENTE: 'Correspondente',
	DONO: 'Dono',
}

export function papelLegivel(papel: string): string {
	return PAPEL_LEGIVEL[papel] ?? papel
}
