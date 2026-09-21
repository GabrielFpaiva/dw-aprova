/**
 * Mesmos 4 papéis internos de `packages/api/src/shared/auth/Papel.ts` (`PAPEIS_INTERNOS`),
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
	ADMIN_IMOVEIS: 'Administrador de imóveis',
	ADMIN_GERAL: 'Administrador geral',
}

export function papelLegivel(papel: string): string {
	return PAPEL_LEGIVEL[papel] ?? papel
}
