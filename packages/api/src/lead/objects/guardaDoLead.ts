/** D-35 (decisão do Gabriel, 04/12): o lead sem cliente sai depois de 12 meses sem contato. */
export const MESES_SEM_CONTATO = 12

/**
 * A hora antes da qual o último contato já passou da guarda: 12 meses de calendário antes de `agora`, em UTC. O dia que não
 * existe no mês de destino (29/02) cai no último dia dele, para nada sair antes do prazo.
 *
 * shortcut: repete a conta do `limiteDaGuarda` das mensagens da Duda (`atendimento/objects/guarda.ts`, na #419), que ainda
 * não está na main; quando a #419 entrar, esta função passa a chamar aquela.
 */
export function limiteSemContato(agora: Date): Date {
	const ano = agora.getUTCFullYear() - Math.floor(MESES_SEM_CONTATO / 12)
	const mes = agora.getUTCMonth() - (MESES_SEM_CONTATO % 12)
	const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate()
	const limite = new Date(agora)
	limite.setUTCFullYear(ano, mes, Math.min(agora.getUTCDate(), ultimoDia))
	return limite
}
