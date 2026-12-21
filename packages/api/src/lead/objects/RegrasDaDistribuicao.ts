/**
 * Os números da distribuição automática dos leads (desenho de 08/12/2026, decisões do Cauet de 21/12). Moram na linha
 * `distribuicao_de_leads` (mudam sem deploy, pela equipe técnica; a gerente só vê); estes são os padrões, que valem sem
 * linha e que as colunas repetem.
 */
export interface RegrasDaDistribuicao {
	/** A trava de lançamento. Nasce desligada: a equipe técnica liga com o ok do Gabriel; não há botão na tela. */
	ligada: boolean
	/** Desde quando está ligada: só o lead nascido depois entra (o que já estava na fila não sai sozinho). */
	ligadaEm: Date | null
	/** Quanto cada corretor tem para aceitar. */
	prazoDoAceiteMinutos: number
	/** Quantos corretores a distribuição tenta antes de devolver o lead à gerente. */
	tentativas: number
	/** A hora (de João Pessoa) em que a distribuição começa a enviar, inclusive. */
	abreAs: number
	/** A hora em que para de enviar, exclusive: o lead da noite espera e sai na abertura. */
	fechaAs: number
	/** Quanto tempo do horário o corretor que aceitou tem para registrar o primeiro contato antes de ser cobrado. */
	cobrancaMinutos: number
	/** Com quanto tempo do horário sem contato a gerente é avisada (e decide se passa para outro). */
	avisoAGerenteMinutos: number
	/** Quantos envios seguidos sem resposta (a recusa não conta) tiram o corretor da distribuição até a abertura seguinte. */
	perdidosParaPausar: number
	/** Quanto tempo do horário o lead espera quando não há ninguém disponível, antes de ir à gerente. */
	semNinguemMinutos: number
}

export const REGRAS_DA_DISTRIBUICAO_PADRAO: RegrasDaDistribuicao = {
	ligada: false,
	ligadaEm: null,
	prazoDoAceiteMinutos: 5,
	tentativas: 3,
	abreAs: 8,
	fechaAs: 20,
	cobrancaMinutos: 60,
	avisoAGerenteMinutos: 180,
	perdidosParaPausar: 2,
	semNinguemMinutos: 10,
}
