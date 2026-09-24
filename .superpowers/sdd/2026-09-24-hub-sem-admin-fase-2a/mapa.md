## Mapa da varredura

Cada linha da API com `ADMIN_GERAL`/`ADMIN_IMOVEIS` hoje (fora de teste), e o destino. A Task dona está entre colchetes.

| Arquivo | Hoje | Depois |
|---|---|---|
| `shared/auth/Papel.ts` | enum + `PAPEIS_INTERNOS` com os dois admins | `DONO`; sem admins [T1] |
| `cliente/objects/EscopoDeClientes.ts:20,32` | `ADMIN_GERAL` → TODOS; `ADMIN_IMOVEIS` → NENHUM | `DONO` → TODOS; caso `ADMIN_IMOVEIS` sai [T3] |
| `negociacao/objects/EscopoDeNegociacoes.ts:20,27` | idem | `DONO` → TODAS [T3] |
| `documento/objects/AcessoAoDocumento.ts:78,82` | `SIM('ADMIN')`; imóveis `NAO` | `DONO` → `SIM('DONO')` [T3] |
| `financiamento/usecases/carregarProcesso.ts:26` | `ADMIN_GERAL` alcança | `DONO` alcança [T3] |
| `interesse/usecases/{Encerrar,Avancar,Listar}Interesse(s).ts` | `[CORRETOR, ADMIN_GERAL]` | Encerrar/Avancar `[CORRETOR]`; Listar `[CORRETOR, DONO]` [T4] |
| `visita/usecases/{Reagendar,RegistrarDesfecho,Cancelar,Agendar}*.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `visita/usecases/ListarVisitas.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR, DONO]` [T4] |
| `lead/usecases/{LiberarContinuacao,RegistrarContato,EncerrarSemPossibilidade,AbrirLead}.ts` | `[ADMIN_GERAL, CORRETOR]` | `[CORRETOR]` [T4] |
| `lead/usecases/ListarLeads.ts` | `[ADMIN_GERAL, CORRETOR, CORRESPONDENTE]` | `[DONO, CORRETOR, CORRESPONDENTE]` [T4] |
| `cliente/usecases/CadastrarCliente.ts:84` | `[ADMIN_GERAL, CORRETOR]` | `[CORRETOR]`; `corretorId` sai do input [T4] |
| `cliente/usecases/{ObterCliente,ListarClientes}.ts` | admin + corretor + correspondente | `DONO` no lugar [T5] |
| `negociacao/usecases/{IniciarNegociacao,AvancarEtapa}.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `negociacao/usecases/{ListarNegociacoes,ObterNegociacao}.ts` | `[CORRETOR, CORRESPONDENTE, ADMIN_GERAL]` | `DONO` no lugar [T5] |
| `documento/usecases/{ConfirmarAnexo,IniciarAnexo}.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `documento/usecases/{AprovarDocumento,DevolverDocumento}.ts` | `[CORRESPONDENTE, ADMIN_GERAL]` | `[CORRESPONDENTE]` [T6] |
| `documento/usecases/ListarParaRevisao.ts:36,50` | `[CORRESPONDENTE, ADMIN_GERAL]`, admin sem recorte | `[CORRESPONDENTE]`, recorte sempre [T6] |
| `documento/usecases/{ListarDocumentosDoCliente,ObterDocumento,BaixarDocumento}.ts` | admin + corretor + correspondente | `DONO` no lugar [T5] |
| `documento/usecases/ListarEventos.ts:50` | `[ADMIN_GERAL]` | `[DONO]` [T5] |
| `financiamento/usecases/ListarPendencias.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `financiamento/usecases/{ObterProcesso,ListarProcessos}.ts` | `[CORRESPONDENTE, ADMIN_GERAL]` | `[CORRESPONDENTE, DONO]` [T5] |
| `solicitacao/usecases/{Aprovar,Recusar}Solicitacao.ts` | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `solicitacao/usecases/ListarSolicitacoes.ts:42,57` | `[CORRETOR, ADMIN_GERAL]`, admin vê todas | `[CORRETOR, DONO]`, Dono vê todas [T6] |
| `conducao/papeis.ts` `PAPEL_DO_DONO` | `ADMIN_GERAL` | `DONO` [T6] |
| `regra/papeis.ts` `QUEM_CONFIGURA` | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `titular/papeis.ts` `QUEM_ATENDE_O_TITULAR` | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `estoque/usecases/index.ts:70` `admin` | `[ADMIN_GERAL, ADMIN_IMOVEIS]` | `[DONO]` (renomear a constante para `dono`) [T6] |
| `equipe/usecases/*` (`Convidar`, `Listar`, `Desativar`, `EditarPermissoes`, `RedistribuirProcessos`) | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `equipe/usecases/DefinirDisponibilidade.ts:38,49` | `[CORRESPONDENTE, ADMIN_GERAL]`; admin edita qualquer um | `[CORRESPONDENTE, DONO]`; Dono edita qualquer um [T6] |
| `equipe/errors/index.ts:26`, `handlers/internal.ts:53,56`, `DesativarUsuario.ts:41-45`, `EditarPermissoes.ts:51` | `ULTIMO_ADMIN_GERAL` | `ULTIMO_DONO` [T6] |
| `equipe/repositories/{Drizzle,Mock}UsuarioRepository.ts` `travarAdminsGeraisAtivos` | filtra `ADMIN_GERAL` | `travarDonosAtivos`, filtra `DONO` [T6] |
| `shared/notificacao/regras.ts:67,430` | admins ativos | donos ativos (`administradoresAtivos` → `donosAtivos`) [T6] |
| `hub/usecases/*` leituras do admin (`VisaoGeralAdmin`, `FilaDeLeads`, `CarteiraDeClientes`, `ClientePorCpf`, `DetalheDoCliente`, `ListaDeNegociacoes`, `DetalheDaNegociacao`, `FilaDeProcessos`, `DetalheDoProcesso`, `EquipeComCarga`, `TrilhaDeAuditoria`) | `ADMIN_GERAL` | `DONO` no lugar — as que a spec tira saem na 2E, não aqui [T5] |
| `hub/usecases/{EstoquePorEmpreendimento,UnidadesDoEmpreendimento}.ts` | `[ADMIN_GERAL, ADMIN_IMOVEIS, CORRETOR]` | `[DONO, CORRETOR]` [T5] |
| `hub/repositories/DrizzleLeiturasDoHub.ts:1062,1073,1097` (SQL cru) | `'ADMIN_GERAL', 'ADMIN_IMOVEIS'` | `'DONO'` [T5] |
| comentários (`MeuPerfil.ts:27`, `ListarEventos.ts:38`, `IniciarNegociacao.ts:92`, `titular/papeis.ts:6`, `EstoquePorEmpreendimento.ts:39`) | citam o admin | citam o Dono [na Task do arquivo] |

---

