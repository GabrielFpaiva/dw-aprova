/**
 * Os textos do aviso verde (`AvisoFlutuante`) das ações do percurso que terminavam sem dizer nada
 * (supertask de 29/09, A8 item 5). O anexo da B09, o envio da C02 e a entrega da B08 já avisavam, cada
 * um com o seu texto, e ficam como estão.
 */

export function avisoDaDecisao(acao: 'aprovar' | 'devolver', tipo: string): string {
	return acao === 'aprovar' ? `Documento aprovado: ${tipo}.` : `Documento devolvido ao corretor: ${tipo}.`
}

export const SIMULACAO_SALVA = 'Simulação salva no processo.'

export function avisoDoRetorno(retorno: {
	tipo: 'CONFORMIDADE' | 'INCONFORMIDADE'
	paraOCorretor: boolean
}): string {
	if (retorno.tipo === 'CONFORMIDADE') return 'Conformidade registrada.'
	return retorno.paraOCorretor
		? 'Inconformidade registrada: a correção foi pedida ao corretor.'
		: 'Inconformidade registrada.'
}

/** As ações do financiamento do corretor sem diálogo (B08 e o próximo passo da B16), pela rota. */
const DO_FINANCIAMENTO: [RegExp, string][] = [
	[/\/documentacao-anexada$/, 'Documentação enviada ao correspondente.'],
	[/\/aceite$/, 'Aceite da simulação registrado.'],
	[/\/contrato-assinado$/, 'Contrato assinado registrado.'],
	[/\/resolucao$/, 'Correção registrada: o processo volta ao correspondente.'],
	[/\/entrevista$/, 'Entrevista da renda informal registrada.'],
]

export function avisoDaAcaoDoFinanciamento(caminho: string): string | null {
	return DO_FINANCIAMENTO.find(([rota]) => rota.test(caminho))?.[1] ?? null
}
