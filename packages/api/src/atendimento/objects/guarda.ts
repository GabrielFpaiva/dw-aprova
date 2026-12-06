/**
 * Por quanto tempo as mensagens da Duda ficam guardadas (D-9), e o lead sem cliente fica sem contato antes de sair (D-35, que usa
 * o mesmo `limiteDaGuarda`). A rotina diária apaga as mensagens mais velhas, e a página
 * `/privacidade` do site lê o número daqui: por isso este arquivo não importa nada (um teste confere).
 */
export const MESES_DE_GUARDA = 12

/** A mensagem mandada antes desta hora já passou da guarda. Em meses de calendário, no UTC. */
export function limiteDaGuarda(agora: Date): Date {
	const limite = new Date(agora)
	limite.setUTCMonth(limite.getUTCMonth() - MESES_DE_GUARDA)
	// o dia que não existe no mês de destino cai no mês seguinte: volta ao último do mês, e nada sai antes do prazo
	if (limite.getUTCDate() !== agora.getUTCDate()) limite.setUTCDate(0)
	return limite
}
