/**
 * As siglas que ficam em caixa alta no rótulo do cartão. Lista fechada, e não "palavra curta sem vogal": TIPO, NOME e
 * OBS têm até 4 letras e não são siglas. As que o Hub tem em coluna de tabela: CPF, CRECI e VGV; o resto é o que a
 * próxima coluna com sigla vai precisar.
 */
const SIGLAS = new Set(['CPF', 'CNPJ', 'RG', 'CEP', 'UF', 'ID', 'CRECI', 'VGV'])

const PT = 'pt-BR'

/**
 * O rótulo da coluna como o cartão do celular o mostra (125-D3, C-23): em frase, e não em caixa alta. As telas
 * escrevem o rótulo em caixa alta porque é assim que o cabeçalho da tabela o desenha (o `thead` não muda). "SITUAÇÃO" vira
 * "Situação", "MOTIVO DO BLOQUEIO" vira "Motivo do bloqueio"; a sigla (CPF) e a palavra com número (T3) ficam como estão.
 * O rótulo que já tem minúscula ("Lead", "WhatsApp") passa como veio.
 */
export function rotuloDoCartao(rotulo: string): string {
	if (rotulo !== rotulo.toLocaleUpperCase(PT)) return rotulo
	return rotulo
		.split(' ')
		.map((palavra, i) => {
			if (SIGLAS.has(palavra) || /\d/.test(palavra)) return palavra
			const minuscula = palavra.toLocaleLowerCase(PT)
			return i === 0 ? minuscula.charAt(0).toLocaleUpperCase(PT) + minuscula.slice(1) : minuscula
		})
		.join(' ')
}
