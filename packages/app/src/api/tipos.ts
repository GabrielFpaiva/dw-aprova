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
}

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

/** `SITUACOES_DA_IDENTIDADE` (`identidade/entities/SessaoDeIdentidade.ts`), de `GET /identidade/sessao`. */
export type SituacaoDaIdentidade =
	| 'AGUARDANDO'
	| 'CONFIRMADO'
	| 'ROSTO_NAO_CONFIRMADO'
	| 'DOCUMENTO_NAO_CONFIRMADO'
	| 'EXPIRADA'

/** `AbrirSessaoDeIdentidadeOutputSchema` (`identidade/usecases/AbrirSessaoDeIdentidade.ts`). */
export type SessaoDeIdentidade = { url: string; provedor: 'DIDIT' | 'MOCK' }
