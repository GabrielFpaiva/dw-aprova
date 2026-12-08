import { ErroDaApi } from './api'
import { somenteDigitos } from './cadastroDeCliente'
import { textoGeralDaAcao } from './falhas'
import { decimalDigitado } from './formatar'

/**
 * As regras dos formulários de empreendimento e unidade, copiadas dos schemas de
 * `packages/api/src/estoque/usecases/index.ts`. A API manda só `ENTRADA_INVALIDA`, sem dizer o
 * campo: o que ela recusaria tem de ser pego aqui, campo a campo, para o erro sair no lugar certo.
 */

/** Um campo errado: a mensagem embaixo dele e a linha da coluna de pendências (padrão A14.2). */
export interface ErroDoCampo {
	mensagem: string
	pendencia: string
}

export type ErrosDe<C extends string> = Partial<Record<C, ErroDoCampo>>

// ─── Empreendimento ────────────────────────────────────────────────────────────

export type CampoDoEmpreendimento =
	| 'nome'
	| 'cep'
	| 'logradouro'
	| 'numero'
	| 'bairro'
	| 'cidade'
	| 'uf'
	| 'descricao'
	| 'caracteristicas'
	/** O valor do prédio (task 93): dele saem simulação, VGV e comissão, já que ninguém cadastra unidade. */
	| 'valor'
	/** O que o atendimento do Instagram informa (spec da Duda, D-17). Opcionais, como na API. */
	| 'parcelaAPartirDe'
	| 'quartos'
	| 'metragem'
	| 'entrega'

export type ValoresDoEmpreendimento = Record<CampoDoEmpreendimento, string>

/** Uma imagem da galeria: a chave é o que vai para a API; a URL, só a miniatura. */
export interface ImagemDaGaleria {
	chave: string
	/** URL assinada da leitura ou `blob:` do arquivo recém-enviado; `null` se o storage não achou. */
	url: string | null
}

export const EMPREENDIMENTO_VAZIO: ValoresDoEmpreendimento = {
	nome: '',
	cep: '',
	logradouro: '',
	numero: '',
	bairro: '',
	cidade: '',
	uf: '',
	descricao: '',
	caracteristicas: '',
	valor: '',
	parcelaAPartirDe: '',
	quartos: '',
	metragem: '',
	entrega: '',
}

/** "58038-000", montado enquanto se digita. */
export function mascararCep(valor: string): string {
	const d = somenteDigitos(valor).slice(0, 8)
	return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

/** Uma característica por linha; linha em branco não conta. */
export function caracteristicasDigitadas(texto: string): string[] {
	return texto
		.split('\n')
		.map(linha => linha.trim())
		.filter(Boolean)
}

const obrigatorio = (rotulo: string, genero: 'o' | 'a' = 'o'): ErroDoCampo => ({
	mensagem: `Informe ${genero} ${rotulo.toLowerCase()}.`,
	pendencia: `${rotulo} em branco`,
})

export function validarEmpreendimento(v: ValoresDoEmpreendimento): ErrosDe<CampoDoEmpreendimento> {
	const erros: ErrosDe<CampoDoEmpreendimento> = {}
	const nome = v.nome.trim()
	if (!nome) erros.nome = obrigatorio('Nome')
	else if (nome.length > 160)
		erros.nome = { mensagem: 'O nome passa de 160 caracteres.', pendencia: 'Nome longo demais' }

	if (v.cep.trim() && !/^\d{5}-?\d{3}$/.test(v.cep.trim()))
		erros.cep = { mensagem: 'CEP incompleto. Confira os 8 dígitos.', pendencia: 'Faltam dígitos' }

	if (v.uf.trim() && !/^[A-Za-z]{2}$/.test(v.uf.trim()))
		erros.uf = { mensagem: 'A UF tem duas letras, como PB.', pendencia: 'UF inválida' }
	// Opcional, como na API: o empreendimento de antes não tinha. Sem ele, a venda não assina.
	if (v.valor.trim() && !valorDigitado(v.valor))
		erros.valor = {
			mensagem: 'Valor inválido. Use só números, como 281.000,00.',
			pendencia: 'Valor inválido',
		}
	if (v.parcelaAPartirDe.trim() && !parcelaDigitada(v.parcelaAPartirDe))
		erros.parcelaAPartirDe = {
			mensagem: 'Parcela inválida. Use só números, como 850,00.',
			pendencia: 'Parcela inválida',
		}
	for (const [campo, rotulo, maximo] of TEXTOS_DO_ATENDIMENTO)
		if (v[campo].trim().length > maximo)
			erros[campo] = { mensagem: `${rotulo} passa de ${maximo} caracteres.`, pendencia: 'Texto longo demais' }
	return erros
}

/** Os limites do `empreendimentoInput` da API, depois do `trim()`. */
const TEXTOS_DO_ATENDIMENTO = [
	['quartos', 'Quartos', 40],
	['metragem', 'Metragem', 40],
	['entrega', 'Entrega', 60],
] as const

/** O corpo de `POST /empreendimentos` e de `PUT /empreendimentos/:id` (sem o id). */
export function corpoDoEmpreendimento(v: ValoresDoEmpreendimento, galeria: ImagemDaGaleria[]) {
	return {
		nome: v.nome.trim(),
		endereco: {
			logradouro: v.logradouro.trim(),
			numero: v.numero.trim(),
			bairro: v.bairro.trim(),
			cidade: v.cidade.trim(),
			uf: v.uf.trim().toUpperCase(),
			cep: mascararCep(v.cep),
		},
		descricao: v.descricao.trim(),
		caracteristicas: caracteristicasDigitadas(v.caracteristicas),
		// Chave, nunca URL: a URL da foto antiga expira em 1 h, e a API só aceita `fotos/…` e `galeria/…`.
		galeria: galeria.map(imagem => imagem.chave),
		// em branco é null: a edição sem valor apaga o que estava, como o Gerente pediu
		valor: valorDigitado(v.valor),
		parcelaAPartirDe: parcelaDigitada(v.parcelaAPartirDe),
		quartos: v.quartos.trim() || null,
		metragem: v.metragem.trim() || null,
		entrega: v.entrega.trim() || null,
	}
}

/** O que `GET /empreendimentos-admin/:id` devolve (ObterEmpreendimentoOutputSchema). */
export interface EmpreendimentoLido {
	id: string
	nome: string
	endereco: { logradouro: string; numero: string; bairro: string; cidade: string; uf: string; cep: string }
	descricao: string
	caracteristicas: string[]
	/** URLs assinadas, só das imagens que o storage achou. */
	galeria: string[]
	/** As chaves, todas. É isto que volta no `PUT`. */
	galeriaChaves: string[]
	publicado: boolean
	/** O valor do prédio (task 93); a API de antes não manda. */
	valor?: string | null
	/** Os campos do atendimento (Duda); a API de antes não manda. */
	parcelaAPartirDe?: string | null
	quartos?: string | null
	metragem?: string | null
	entrega?: string | null
}

/** "281000.00" vira "281.000", e "281000.50" vira "281.000,50": o formato de quem digita. */
function valorNaEdicao(decimal: string): string {
	const n = Number(decimal)
	return n.toLocaleString('pt-BR', {
		minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
		maximumFractionDigits: 2,
	})
}

export function valoresDoEmpreendimento(e: EmpreendimentoLido): ValoresDoEmpreendimento {
	return {
		nome: e.nome,
		cep: mascararCep(e.endereco.cep),
		logradouro: e.endereco.logradouro,
		numero: e.endereco.numero,
		bairro: e.endereco.bairro,
		cidade: e.endereco.cidade,
		uf: e.endereco.uf,
		descricao: e.descricao,
		caracteristicas: e.caracteristicas.join('\n'),
		valor: e.valor ? valorNaEdicao(e.valor) : '',
		parcelaAPartirDe: e.parcelaAPartirDe ? valorNaEdicao(e.parcelaAPartirDe) : '',
		quartos: e.quartos ?? '',
		metragem: e.metragem ?? '',
		entrega: e.entrega ?? '',
	}
}

/**
 * A galeria da edição parte das chaves. A leitura pula a URL da imagem que sumiu do storage, e aí
 * as duas listas deixam de andar juntas: sem como saber qual faltou, nenhuma ganha miniatura — mas
 * todas as chaves ficam, e salvar não apaga nada.
 */
export function galeriaDoEmpreendimento(e: Pick<EmpreendimentoLido, 'galeria' | 'galeriaChaves'>) {
	const alinhadas = e.galeria.length === e.galeriaChaves.length
	return e.galeriaChaves.map((chave, i) => ({ chave, url: alinhadas ? (e.galeria[i] ?? null) : null }))
}

/** O que o ViaCEP devolve, no que importa. Com `erro`, o CEP não existe. */
export interface RespostaDoViaCep {
	logradouro?: string
	bairro?: string
	localidade?: string
	uf?: string
	erro?: boolean | string
}

/**
 * Os campos que o CEP preenche. Só o que veio preenchido: CEP geral de cidade pequena não tem
 * logradouro nem bairro, e aí o que a pessoa já digitou fica.
 */
export function enderecoDoViaCep(r: RespostaDoViaCep): Partial<ValoresDoEmpreendimento> | null {
	if (r.erro) return null
	const campos: Partial<ValoresDoEmpreendimento> = {}
	if (r.logradouro) campos.logradouro = r.logradouro
	if (r.bairro) campos.bairro = r.bairro
	if (r.localidade) campos.cidade = r.localidade
	if (r.uf) campos.uf = r.uf
	return campos
}

/** Tipos que o bucket aceita para a galeria (o `IniciarEnvioDaGaleria` recusa o resto). */
export const TIPOS_DE_IMAGEM = ['image/png', 'image/jpeg'] as const

/**
 * O teto técnico de arquivo (`TETO_DE_ARQUIVO_MB`, na API): acima dele o zod recusa com
 * `ENTRADA_INVALIDA`, antes de o usecase olhar o limite da G05. A tela confere antes de pedir.
 */
export const TETO_DA_IMAGEM_MB = 50
export const TETO_DA_IMAGEM_BYTES = TETO_DA_IMAGEM_MB * 1024 * 1024

/**
 * A frase de uma imagem que não entrou na galeria. `'acima-do-teto'` é a recusa da própria tela,
 * antes de chamar a API. A tela junta as frases de todas as que falharam (anexo B, P2 do N6: a
 * última falha apagava as outras, e a foto grande demais caía em "Tente de novo").
 */
export function mensagemDoEnvioDaImagem(nome: string, erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'ARQUIVO_ACIMA_DO_LIMITE')
		return `${nome} passa do limite de ${erro.detalhes.limiteMb ?? '?'} MB por arquivo.`
	if (erro === 'acima-do-teto' || (erro instanceof ErroDaApi && erro.codigo === 'ENTRADA_INVALIDA'))
		return `${nome} passa do limite de ${TETO_DA_IMAGEM_MB} MB por arquivo.`
	return `Não deu para enviar ${nome}. Tente de novo.`
}

// ─── Valor ─────────────────────────────────────────────────────────────────────

/**
 * O valor que a API aceita (`valorDaUnidadeAceito`, em `packages/api/src/estoque/objects`): até 10
 * dígitos inteiros e 2 de centavos, como string, e mais que zero — o contrato congela esse valor como
 * VGV, e não há venda de R$ 0 (review da #188).
 */
export function valorDigitado(texto: string): string | null {
	const decimal = decimalDigitado(texto)
	return decimal && /^\d{1,10}(\.\d{1,2})?$/.test(decimal) && Number(decimal) > 0 ? decimal : null
}

/** A parcela que a API aceita (`parcelaAceita`): até 8 dígitos inteiros e 2 de centavos, mais que zero. */
export function parcelaDigitada(texto: string): string | null {
	const decimal = decimalDigitado(texto)
	return decimal && /^\d{1,8}(\.\d{1,2})?$/.test(decimal) && Number(decimal) > 0 ? decimal : null
}
