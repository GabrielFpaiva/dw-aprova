import type { EstadoJornada } from '../../../api/src/jornada/enums/EstadoJornada'
import type { TelaId } from '../../../api/src/jornada/enums/TelaId'

/**
 * O contrato que o app lê, copiado dos `OutputSchema` da API (datas chegam como texto ISO). Os arquivos da API usam
 * alias de import, então o app não importa os schemas: copia, e cada tipo diz de qual schema veio. Campo novo na
 * API entra aqui; lista lida com `?? []` onde a tela a percorre.
 */

/** `IdentificarClienteOutputSchema` (`identificacao/usecases/IdentificarCliente.ts`). */
export type RespostaDaIdentificacao =
	| { situacao: 'CODIGO_ENVIADO'; desafioId: string; destino: string }
	| { situacao: 'INFORME_CONTATO'; desafioId: string }
	| { situacao: 'FALE_COM_A_DW' }

/** `CodigoEnviadoSchema` (`identificacao/usecases/enviarCodigoDoDesafio.ts`), de `/contato` e de `/reenviar`. */
export type RespostaDoContato = { situacao: 'CODIGO_ENVIADO'; desafioId: string; destino: string }

/** `VerificarCodigoOutputSchema` (`identificacao/usecases/VerificarCodigo.ts`). */
export type RespostaDaVerificacao = {
	clienteId: string
	token: string
	expiraEm: string
	refreshToken: string
	refreshExpiraEm: string
}

/** `ObterJornadaOutputSchema` (`jornada/usecases/ObterJornada.ts`). */
export type Jornada = {
	estado: EstadoJornada
	telaAtual: TelaId
	tipoRenda: string | null
	documentosEnviados: number
	documentosExigidos: number
	/** Da frente 4 (`ObterJornadaOutputSchema`); opcionais até a API com a PR C estar no ar. */
	comprovanteEnviado?: boolean
	devolvidos?: { tipo: string; motivo: string | null }[]
	/** O que falta da renda da entrada, por tipo: o app escolhe a 05C ou a 05D por isto (sem ele, conta pelo contador). */
	faltamDaRenda?: { tipo: string; faltam: number }[]
	/**
	 * Task 106 (D): o estado civil declarado, ou `null` sem declaração. A **presença da chave** é o sinal de que a API
	 * tem a rota nova (`PUT /cliente/estado-civil`): a de antes não manda a chave, e o app não mostra o campo.
	 */
	estadoCivil?: EstadoCivil | null
}

/** `EstadoCivil` (`cliente/enums/EstadoCivil.ts`). */
export type EstadoCivil = 'SOLTEIRO' | 'CASADO' | 'UNIAO_ESTAVEL' | 'DIVORCIADO' | 'VIUVO'

/** `TipoRenda`(`cliente/enums/TipoRenda.ts`): a escolha da 05B. */
export type TipoRenda = 'FORMAL' | 'INFORMAL' | 'FORMAL_E_INFORMAL'

/** `InformarRendaOutputSchema` e irmãos (a análise e a conta, `jornada/usecases`). */
export type RespostaDaJornada = { estado: EstadoJornada; telaAtual: TelaId }

/** `AvaliarCreditoDaJornadaOutputSchema` (`jornada/usecases/AvaliarCreditoDaJornada.ts`). */
export type RespostaDoCredito = { estado: EstadoJornada; telaAtual: TelaId }

/** O `faixa` de `estoque/usecases/index.ts`: das unidades disponíveis, `null` sem nenhuma. */
export type Faixa = { de: number; ate: number } | null

/** `VitrineDeEmpreendimentosOutputSchema` (`estoque/usecases/index.ts`). Nunca o valor. */
export type ItemDaVitrine = {
	id: string
	nome: string
	bairro: string
	cidade: string
	uf: string
	/** URLs públicas, na ordem da galeria; a primeira é a capa. */
	fotos: string[]
	quartos: Faixa
	metragem: Faixa
}

/** O `endereco` de `estoque/usecases/index.ts`. */
export type Endereco = {
	logradouro: string
	numero: string
	bairro: string
	cidade: string
	uf: string
	cep: string
}

/** `empreendimentoViewSchema` (`estoque/usecases/index.ts`), de `GET /empreendimentos/:id`. */
export type Empreendimento = {
	id: string
	nome: string
	endereco: Endereco
	descricao: string
	caracteristicas: string[]
	galeria: string[]
	galeriaChaves: string[]
	publicado: boolean
	/** O valor do prédio (task 93), em reais como texto decimal ("189000.00"). `null` sem valor: o "A partir de" some. */
	valor: string | null
}

/** O `PreferenciaAndar` da API (task 93): ninguém cadastra unidade, o cliente diz o andar que prefere. */
export type PreferenciaAndar = 'TERREO' | 'INTERMEDIARIO' | 'ULTIMO'

/** O `EtapaNegociacao` da API (`negociacao/enums/EtapaNegociacao.ts`). */
export type EtapaNegociacao =
	| 'INICIADA'
	| 'FINANCIAMENTO_EM_ANDAMENTO'
	| 'CONTRATO_ASSINADO'
	| 'IMOVEL_ENTREGUE'
	| 'CANCELADA'

/** `ObterMinhaNegociacaoOutputSchema` (`negociacao/usecases/ObterMinhaNegociacao.ts`). */
export type MinhaNegociacao = {
	id: string
	etapa: EtapaNegociacao
	empreendimentoId: string | null
	preferenciaAndar: PreferenciaAndar | null
	unidadeId: string | null
	bloco: string | null
	numero: string | null
	valor: string | null
	/** Só o primeiro nome e o WhatsApp (task 31, decisão 2); `whatsapp` nulo sem cadastro. */
	corretor: { primeiroNome: string; whatsapp: string | null } | null
	atualizadoEm: string | null
}

/** `ObterMeuFinanciamentoOutputSchema` (`financiamento/usecases/ObterMeuFinanciamento.ts`). A situação, o app só lê. */
export type MeuFinanciamento = {
	situacao: string
	valorUnidade: string | null
	entrada: string | null
	parcelaEstimada: string | null
	atualizadoEm: string
}

/** `ObterMeuInteresseOutputSchema` (`interesse/usecases/ObterMeuInteresse.ts`). */
export type MeuInteresse = {
	empreendimentoId: string
	empreendimentoNome: string
	bairro: string
	enviadoEm: string
}

/** `ObterMeusDadosOutputSchema` (`cliente/usecases/ObterMeusDados.ts`). O CPF chega mascarado. */
export type MeusDados = {
	nome: string | null
	cpfMascarado: string
	email: string | null
	telefone: string | null
	renda: { tipo: 'FORMAL' | 'INFORMAL' | 'FORMAL_E_INFORMAL'; valorMensalCentavos: number | null } | null
}

/** `ObterMeuPedidoDeEliminacaoOutputSchema` (`titular/usecases`): só a situação, nenhum texto da equipe. */
export type SituacaoDaExclusao =
	| 'RECEBIDO'
	| 'EM_ANALISE'
	| 'CONCLUIDO'
	| 'MANTIDO_POR_OBRIGACAO_LEGAL'
	| 'ENCERRADO'
export type MeuPedidoDeExclusao = {
	pedido: { pedidoId: string; situacao: SituacaoDaExclusao; recebidoEm: string; venceEm: string } | null
}

/** Um item de `ListarMeusDocumentosOutputSchema` (`documento/usecases/ListarMeusDocumentos.ts`). */
export type ItemDosMeusDocumentos = {
	tipo: string
	situacao: 'FALTA' | 'EM_REVISAO' | 'APROVADO' | 'DEVOLVIDO'
	documentoId: string | null
	/** Falso no RG devolvido: volta pelo corretor (ruling I8 da 31). */
	enviaPeloApp: boolean
}

/**
 * A resposta de `GET /meus-documentos`. `consulta` (task 119, D-4): sem negociação, a lista é a da pré-aprovação, só para
 * ler. Pode faltar (a API de antes): vale como falso.
 */
export type RespostaDosMeusDocumentos = { itens: ItemDosMeusDocumentos[]; consulta?: boolean }

/** `SITUACOES_DA_IDENTIDADE` (`identidade/usecases/RegistrarIdentidade.ts`), de `POST /identidade`. */
export type SituacaoDaIdentidade = 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO' | 'DOCUMENTO_NAO_CONFIRMADO'

/** `RegistrarIdentidadeInputSchema` sem o consentimento (o `rotasDaApi` põe o vigente): fotos em base64 de JPEG. */
export type CorpoDaIdentidade = {
	resultado: 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO'
	scores: { similaridade: number; antispoof: number; liveness: number }
	frente: string
	verso: string
}
