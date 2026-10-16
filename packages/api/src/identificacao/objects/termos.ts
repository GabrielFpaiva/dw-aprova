/**
 * A versão dos termos que o app mostra na 03 · Consentimento e que a página `/termos` do site publica (task 29,
 * frente 3). Mudou o texto, muda a versão: o app de antes passa a receber `TERMOS_DESATUALIZADOS` e mostra a 03 de
 * novo.
 *
 * **Sem import nenhum, de propósito.** O app e o site leem este arquivo por caminho relativo, só pela constante: um
 * import aqui (o `zod` do `AceiteSchema`, que mora em `aceite.ts`) iria junto para os dois.
 */
export const TERMOS_VIGENTES = '2026-10'
