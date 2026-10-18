import { navegar } from './navegacao'

/**
 * O que o Hub promete e ainda não faz (spec 2026-09-25-hub-ainda-nao-implementado-design.md).
 * Cada controle sem destino leva à G06 por `pendente(id)`, e a página `/dwhub/em-construcao`
 * lista tudo, as sem task primeiro. Resolveu uma? O botão ganha ação e o item sai daqui (o
 * teste de uso reclama se sobrar).
 */
export interface Pendencia {
	titulo: string
	/** Códigos das telas de onde se chega aqui (pen). */
	telas: readonly string[]
	/** O que falta construir para o controle funcionar. */
	falta: string
	/** Id da task no ClickUp, ou `null` enquanto ninguém criou. */
	task: string | null
	/** Botão redundante: remover é decisão de desenho (Gabriel, no pen). */
	talvezRemover?: true
}

/**
 * Vazia desde 18/10 (task 101): as duas barras redundantes saíram do desenho. A próxima pendência entra aqui
 * (e o tipo de `PENDENCIAS` volta a `{...} as const satisfies Record<string, Pendencia>`).
 */
export const PENDENCIAS: Readonly<Record<string, Pendencia>> = {}

/** `never` com a lista vazia; quando a próxima pendência entrar, troque por a união dos ids (`keyof typeof`). */
export type IdDaPendencia = never

export function rotaDaPendencia(id: IdDaPendencia): string {
	return `/dwhub/em-construcao/${id}`
}

/** A ação de clique de um controle sem destino: vai para a G06 daquela pendência, sem recarregar. */
export function pendente(id: IdDaPendencia): () => void {
	return () => navegar(rotaDaPendencia(id))
}

export function pendenciaPorId(id: string): (Pendencia & { id: IdDaPendencia }) | null {
	if (!Object.hasOwn(PENDENCIAS, id)) return null
	const chave = id as IdDaPendencia
	return { id: chave, ...PENDENCIAS[chave] }
}

/** A lista da página: primeiro o que não tem task, que é o que falta criar no backlog. */
export function pendenciasEmOrdem(): (Pendencia & { id: IdDaPendencia })[] {
	return Object.keys(PENDENCIAS)
		.map(id => ({ id, ...PENDENCIAS[id] }) as Pendencia & { id: IdDaPendencia })
		.sort(
			(a, b) =>
				Number(a.task !== null) - Number(b.task !== null) || a.titulo.localeCompare(b.titulo, 'pt-BR'),
		)
}

export function urlDaTask(task: string): string {
	return `https://app.clickup.com/t/${task}`
}
