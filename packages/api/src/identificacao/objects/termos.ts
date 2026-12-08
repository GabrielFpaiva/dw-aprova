/**
 * A versão dos termos que o app mostra na 03 · Consentimento e que a página `/termos` do site publica (task 29,
 * frente 3). Mudou o texto, muda a versão. A `2026-11` trazia a identidade pela Didit; desde a spec de 17/11, `2026-12`:
 * a identidade conferida no celular, sem empresa de fora. A identidade (`RegistrarIdentidade`) exige a vigente; a
 * entrada aceita também as anteriores (ver abaixo).
 *
 * **Sem import nenhum, de propósito.** O app e o site leem este arquivo por caminho relativo, só pela constante: um
 * import aqui (o `zod` do `AceiteSchema`, que mora em `aceite.ts`) iria junto para os dois.
 */
export const TERMOS_VIGENTES = '2026-12.2'

/**
 * As versões que valem como aceite do rosto na identidade (`RegistrarIdentidade`). A `2026-12.2` só acrescenta a conversa com
 * a Duda e quem hospeda o sistema; o que diz do rosto é o mesmo da `2026-12`. As duas valem nos dois sentidos: o app das lojas
 * manda `2026-12`, e o app web novo, que pode subir antes da API, manda `2026-12.2` (Vigia na #428). A próxima troca que mexer
 * no rosto tira as anteriores.
 */
export const TERMOS_DO_ROSTO: readonly string[] = ['2026-12', '2026-12.2']

/**
 * As versões que a **entrada** (identificação e código) aceita (plano da frente 4, P17): a vigente e as anteriores. O
 * app instalado antes da troca segue entrando, e o aceite do rosto, que é onde a biometria entra, exige a vigente na
 * identidade (o app antigo pede para atualizar). A próxima troca decide se a `2026-10` sai daqui.
 */
export const TERMOS_ACEITOS_NA_ENTRADA: readonly string[] = ['2026-10', '2026-11', ...TERMOS_DO_ROSTO]

export function versaoAceitaNaEntrada(versao: string | null | undefined): versao is string {
	return TERMOS_ACEITOS_NA_ENTRADA.includes(versao ?? '')
}
