/**
 * A situação de um envio de lead ao corretor (task 63). Não é coluna: sai das datas do envio e do relógio
 * de quem lê (`EnvioDoLead.situacao`), sem rotina que a atualize.
 */
export enum SituacaoDoEnvio {
	AGUARDANDO = 'AGUARDANDO',
	ACEITO = 'ACEITO',
	RECUSADO = 'RECUSADO',
	EXPIRADO = 'EXPIRADO',
}
