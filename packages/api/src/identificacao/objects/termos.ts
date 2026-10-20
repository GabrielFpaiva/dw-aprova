/**
 * A versão dos termos que o app mostra na 03 · Consentimento e que a página `/termos` do site publica (task 29,
 * frente 3). Mudou o texto, muda a versão. Desde a frente 4: `2026-11`, com a identidade pela Didit (documento, rosto e
 * CPF). A 04A (`AbrirSessaoDeIdentidade`) exige a vigente; a entrada aceita também a anterior (ver abaixo).
 *
 * **Sem import nenhum, de propósito.** O app e o site leem este arquivo por caminho relativo, só pela constante: um
 * import aqui (o `zod` do `AceiteSchema`, que mora em `aceite.ts`) iria junto para os dois.
 */
export const TERMOS_VIGENTES = '2026-11'

/**
 * As versões que a **entrada** (identificação e código) aceita (plano da frente 4, P17): a vigente e a anterior. O app
 * instalado antes da troca segue entrando, e o aceite do rosto, que é onde a biometria entra, exige a vigente na 04A.
 * A próxima troca decide se a `2026-10` sai daqui.
 */
export const TERMOS_ACEITOS_NA_ENTRADA: readonly string[] = ['2026-10', TERMOS_VIGENTES]

export function versaoAceitaNaEntrada(versao: string | null | undefined): versao is string {
	return TERMOS_ACEITOS_NA_ENTRADA.includes(versao ?? '')
}
