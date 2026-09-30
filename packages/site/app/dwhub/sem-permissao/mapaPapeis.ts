/**
 * Mesmos papéis internos de `packages/api/src/shared/auth/Papel.ts` (`PAPEIS_INTERNOS`),
 * traduzidos para o texto que aparece na tela.
 *
 * Não importamos o enum do pacote `api` diretamente: `packages/site` não depende de
 * `packages/api` em runtime (são dois deploys separados, um fala com o outro só por HTTP) —
 * então a lista de papéis é duplicada aqui, como string literal, e não como import.
 */
export const PAPEL_LEGIVEL: Record<string, string> = {
	CORRETOR: 'Corretor',
	CORRESPONDENTE: 'Correspondente',
	GERENTE: 'Gerente',
	/** Desde a task 69, que deu a fila do financeiro ao Hub, o convite o oferece (`PAPEIS_CONVIDAVEIS`). */
	FINANCEIRO: 'Financeiro',
}

/**
 * O nome antigo do Gerente (`DONO`, até a migration 0048 da task 59), que a trilha de auditoria
 * guarda como o papel da época. Sai com o nome de hoje, mas fora de `PAPEL_LEGIVEL`: o convite
 * lista os papéis dali, e não pode oferecer um que a API não aceita mais.
 */
const NOMES_ANTIGOS: Record<string, string> = { DONO: 'GERENTE' }

export function papelLegivel(papel: string): string {
	const vigente = NOMES_ANTIGOS[papel] ?? papel
	return PAPEL_LEGIVEL[vigente] ?? papel
}
