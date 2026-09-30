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
}

/**
 * O nome antigo do Gerente (`DONO`, até a migration 0048 da task 59), que a trilha de auditoria
 * guarda como o papel da época. Sai com o nome de hoje, mas fora de `PAPEL_LEGIVEL`: o convite
 * lista os papéis dali, e não pode oferecer um que a API não aceita mais.
 */
const NOMES_ANTIGOS: Record<string, string> = { DONO: 'GERENTE' }

/**
 * Os papéis internos que ainda não se dão pelo convite nem pela troca de papel (`PAPEIS_CONVIDAVEIS`
 * da API): o `FINANCEIRO` (task 68, decisão 10 da supertask de 29/09). Têm nome na tela, fora de
 * `PAPEL_LEGIVEL`, que é a lista do convite.
 */
const FORA_DO_CONVITE: Record<string, string> = { FINANCEIRO: 'Financeiro' }

export function papelLegivel(papel: string): string {
	const vigente = NOMES_ANTIGOS[papel] ?? papel
	return PAPEL_LEGIVEL[vigente] ?? FORA_DO_CONVITE[vigente] ?? papel
}
