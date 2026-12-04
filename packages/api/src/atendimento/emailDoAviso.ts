import type { EmailProvider } from '@shared/email'

/**
 * De onde o `AvisoAoResponsavel` tira o provedor de e-mail. Fábrica, e não instância, pelo mesmo motivo do
 * `definirDespacho`: o `ResendEmailProvider` lança no construtor sem `RESEND_API_KEY`, e resolvê-lo na subida (a fila da
 * Duda é montada ali) derrubaria a API inteira por causa do e-mail (Codex na #417). Quem monta o container define a
 * fábrica: em produção, o `src/index.ts`; no teste, quem usa o aviso. Estado de módulo, como o despacho.
 */
let fabrica: (() => EmailProvider) | null = null

export function definirEmailDoAviso(nova: (() => EmailProvider) | null): void {
	fabrica = nova
}

/** O provedor, nascido agora; lança se a fábrica não foi definida ou o provedor não tem configuração. */
export function emailDoAviso(): EmailProvider {
	if (!fabrica) throw new Error('o e-mail do aviso ao Gabriel não foi definido (definirEmailDoAviso)')
	return fabrica()
}
