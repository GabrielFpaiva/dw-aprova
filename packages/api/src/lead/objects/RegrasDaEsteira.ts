/**
 * Os números da esteira automática dos leads (desenho aprovado pelo Gabriel em 08/12/2026). São a **proposta inicial**
 * da task: confirmar com a Jhulyenne antes de ligar. Moram na linha `esteira_de_leads` (mudam sem deploy); estes são os
 * padrões, que valem sem linha e que as colunas repetem.
 */
export interface RegrasDaEsteira {
	/** A chave. Nasce desligada: liga com o ok do Gabriel, depois de avisar os corretores. */
	ligada: boolean
	/** Desde quando está ligada: só o lead nascido depois entra (o que já estava na fila não sai sozinho). */
	ligadaEm: Date | null
	/** Quanto cada corretor tem para aceitar. */
	prazoDoAceiteMinutos: number
	/** Quantos corretores a esteira tenta antes de devolver o lead à gerente. */
	tentativas: number
	/** A hora (de João Pessoa) em que a esteira começa a enviar, inclusive. */
	abreAs: number
	/** A hora em que para de enviar, exclusive: o lead da noite espera e sai na abertura. */
	fechaAs: number
	/** Quanto tempo do horário o corretor que aceitou tem para registrar o primeiro contato antes de ser cobrado. */
	cobrancaMinutos: number
	/** Com quanto tempo do horário sem contato a gerente é avisada (e decide se passa para outro). */
	avisoAGerenteMinutos: number
}

export const REGRAS_DA_ESTEIRA_PADRAO: RegrasDaEsteira = {
	ligada: false,
	ligadaEm: null,
	prazoDoAceiteMinutos: 5,
	tentativas: 3,
	abreAs: 8,
	fechaAs: 20,
	cobrancaMinutos: 60,
	avisoAGerenteMinutos: 180,
}
