# Plano — 130.7 · Aceite do lead no celular do corretor

Spec: `docs/superpowers/specs/2026-12-22-task-130-7-aceite-no-celular-design.md`.

1. **Pen:** nó `aUQW4` (390 × 844) no `design/dw-hub.pen`, com o C · Botão e o C · Botão secundário; alvo em
   `design/telas/`; grupo `corretor` do `fidelity.config.json`.
2. **API:** `procura` e `anuncio` em `enviados` (`DrizzleLeiturasDoCorretor`, `LeadsDoCorretor`); o link do `LEAD_ENVIADO`
   (`caminhoNoHub`, com o `tipo` no despacho). Sem migration.
3. **Site:** as decisões em `lib/hub/folhaDoEnvio.ts`; `useFolhaDoEnvio` guarda o estado; `FolhaDoEnvio` desenha;
   `LeadsConectada` liga; `destinoDaNotificacao` leva o lead.
4. **Provas:** testes das decisões, da leitura e do link; e2e a 390 px (`lead-novo-no-celular.spec.ts`); régua do grupo.

Ordem com a #439: ela troca os textos do prazo e o nome do painel. A folha lê o texto do prazo de `envioDoLead.ts`, então
quem entrar depois só ajusta o nome do painel e a frase do e2e.
