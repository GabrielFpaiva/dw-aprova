/**
 * Mesmos papéis internos de `packages/api/src/shared/auth/Papel.ts` (`PAPEIS_INTERNOS`),
 * traduzidos para o texto que aparece nas telas do Hub.
 *
 * Duplicado a partir de `app/dwhub/sem-permissao/mapaPapeis.ts` (mesmo conteúdo), não
 * importado de lá: `mapaPapeis.ts` mora dentro da pasta de uma das 5 telas de autenticação, e
 * a task que criou este arquivo (13 — sidebar pós-login) foi instruída a não editar as
 * pastas dessas telas — nem para trocar um import por um re-export. Duas cópias pequenas e
 * congeladas (o conjunto de papéis internos muda raramente, e é um enum do backend) custam
 * menos do que arriscar mexer numa pasta fora do escopo desta task.
 *
 * Não importamos o enum do pacote `api` diretamente pelo mesmo motivo do arquivo original:
 * `packages/site` não depende de `packages/api` em runtime.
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

/** Um papel de hoje ou um nome antigo dele: o que `papelLegivel` sabe dizer. */
export function ehPapelConhecido(papel: string): boolean {
	return (
		Object.hasOwn(PAPEL_LEGIVEL, papel) ||
		Object.hasOwn(FORA_DO_CONVITE, papel) ||
		Object.hasOwn(NOMES_ANTIGOS, papel)
	)
}
