export enum Papel {
	CLIENTE = 'CLIENTE',
	CORRETOR = 'CORRETOR',
	CORRESPONDENTE = 'CORRESPONDENTE',
	/**
	 * Cuida da casa e vê todos os clientes (spec hub-sem-admin, decisões 10 e 11). Era `DONO` até a
	 * task 59 (migration 0048); ver `papelVigente`.
	 */
	GERENTE = 'GERENTE',
	/**
	 * Registra o pós-conformidade (prefeitura, nota, pagamento, encerramento) no módulo `financeiro`,
	 * ao lado do Gerente (decisão 10 da supertask de 29/09, task 68). Opera só ali: não tem carteira,
	 * negociação nem documento (`escopoDe`, `escopoDeNegociacoes`, `AcessoAoDocumento`). Entra no
	 * convite e na troca de papel (`PAPEIS_CONVIDAVEIS`) desde a task 69, que deu a ele a fila no Hub.
	 */
	FINANCEIRO = 'FINANCEIRO',
}

/** Perfis que operam o Hub. O cliente só usa o app. */
export const PAPEIS_INTERNOS = [
	Papel.CORRETOR,
	Papel.CORRESPONDENTE,
	Papel.GERENTE,
	Papel.FINANCEIRO,
] as const

/**
 * Os papéis que o Hub aceita, como tipo. `Papel` inclui `CLIENTE`, que não opera o Hub —
 * então toda entrada e toda saída de equipe fala neste, e não naquele.
 */
export type PapelInterno = (typeof PAPEIS_INTERNOS)[number]

/**
 * Os papéis que o Gerente dá a alguém: no convite (`ConvidarUsuario`) e na troca de papel
 * (`EditarPermissoes`), que o Hub oferece com a mesma lista (`PAPEL_LEGIVEL` do site). O `FINANCEIRO`
 * entrou na task 69, com a fila e as telas do módulo dele (decisão 10: "não aparece no convite ainda",
 * até ter tela). O cliente fica de fora: não opera o Hub.
 */
export const PAPEIS_CONVIDAVEIS = [
	Papel.CORRETOR,
	Papel.CORRESPONDENTE,
	Papel.GERENTE,
	Papel.FINANCEIRO,
] as const
export type PapelConvidavel = (typeof PAPEIS_CONVIDAVEIS)[number]

/**
 * `valor in Papel` alcançaria o prototype: `'toString'` e `'constructor'` passariam por
 * papel. Como isso decide autorização a partir de um claim do token, a checagem é contra a
 * lista de valores, não contra as chaves do objeto.
 */
export function isPapel(valor: unknown): valor is Papel {
	return typeof valor === 'string' && (Object.values(Papel) as string[]).includes(valor)
}

/**
 * O nome antigo do Gerente: `DONO` (até a 0048, task 59). Um token emitido antes da migration guarda
 * o nome antigo até a sessão renovar, e a linha de `usuario` o guarda entre o deploy da API e a
 * migration, que vai à mão depois. `ADMIN_GERAL` (até a 0036) saiu uma semana depois do deploy da
 * fase 2 (25/09): toda sessão daquela época já renovou, e a 0036 trocou o papel no banco e no Auth.
 */
const NOMES_ANTIGOS: Readonly<Record<string, Papel>> = { DONO: Papel.GERENTE }

/**
 * Como o Gerente pode estar gravado no banco: `GERENTE`, ou `DONO` entre o deploy da API da task 59
 * e a migration 0048, que vai à mão. Toda consulta que filtra pelo papel do Gerente usa esta lista, e
 * toda linha lida passa por `papelVigente`. Transição de um deploy: sai com os apelidos `/hub/dono/*`.
 */
export const GERENTE_NO_BANCO: readonly string[] = [Papel.GERENTE, 'DONO']

/** Os papéis internos como podem estar gravados no banco (ver `GERENTE_NO_BANCO`). */
export const PAPEIS_INTERNOS_NO_BANCO: readonly string[] = [...PAPEIS_INTERNOS, 'DONO']

/** O papel de hoje para um valor lido do token ou do banco; `null` quando não é papel nenhum. */
export function papelVigente(valor: unknown): Papel | null {
	if (isPapel(valor)) return valor
	if (typeof valor === 'string' && Object.hasOwn(NOMES_ANTIGOS, valor)) return NOMES_ANTIGOS[valor] ?? null
	return null
}
