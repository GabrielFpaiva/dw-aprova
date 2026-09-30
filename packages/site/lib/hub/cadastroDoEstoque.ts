import { ErroDaApi } from './api'
import { somenteDigitos } from './cadastroDeCliente'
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

	const cep = somenteDigitos(v.cep)
	if (!cep) erros.cep = obrigatorio('CEP')
	else if (cep.length !== 8)
		erros.cep = { mensagem: 'CEP incompleto. Confira os 8 dígitos.', pendencia: 'Faltam dígitos' }

	if (!v.logradouro.trim()) erros.logradouro = obrigatorio('Logradouro')
	if (!v.numero.trim()) erros.numero = obrigatorio('Número')
	if (!v.bairro.trim()) erros.bairro = obrigatorio('Bairro')
	if (!v.cidade.trim()) erros.cidade = obrigatorio('Cidade', 'a')
	if (!/^[A-Za-z]{2}$/.test(v.uf.trim()))
		erros.uf = v.uf.trim()
			? { mensagem: 'A UF tem duas letras, como PB.', pendencia: 'UF inválida' }
			: obrigatorio('UF', 'a')
	return erros
}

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
	if (erro instanceof ErroDaApi && erro.codigo === 'ARQUIVO_ACIMA_DO_LIMITE')
		return `${nome} passa do limite de ${erro.detalhes.limiteMb ?? '?'} MB por arquivo.`
	if (erro === 'acima-do-teto' || (erro instanceof ErroDaApi && erro.codigo === 'ENTRADA_INVALIDA'))
		return `${nome} passa do limite de ${TETO_DA_IMAGEM_MB} MB por arquivo.`
	return `Não deu para enviar ${nome}. Tente de novo.`
}

// ─── Unidade ───────────────────────────────────────────────────────────────────

export type CampoDaUnidade = 'bloco' | 'numero' | 'andar' | 'planta' | 'quartos' | 'metragem' | 'valor'

export type ValoresDaUnidade = Record<CampoDaUnidade, string>

export const UNIDADE_VAZIA: ValoresDaUnidade = {
	bloco: '',
	numero: '',
	andar: '',
	planta: '',
	quartos: '',
	metragem: '',
	valor: '',
}

const INT4 = 2147483647

/**
 * "78,5" ou "78.50" como número com até duas casas; null se não é isso. Com vírgula, o ponto é
 * milhar ("1.200,50"); sem ela, o ponto é a casa decimal.
 */
export function metragemDigitada(texto: string): number | null {
	const semUnidade = texto.replace(/\s|m²|m2/gi, '')
	const limpo = semUnidade.includes(',') ? semUnidade.replace(/\./g, '').replace(',', '.') : semUnidade
	if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null
	const n = Number(limpo)
	return n > 0 && n <= 999999.99 ? n : null
}

/**
 * O valor que a API aceita (`valorDaUnidadeAceito`, em `packages/api/src/estoque/objects`): até 10
 * dígitos inteiros e 2 de centavos, como string, e mais que zero — o contrato congela esse valor como
 * VGV, e não há venda de R$ 0 (review da #188).
 */
export function valorDigitado(texto: string): string | null {
	const decimal = decimalDigitado(texto)
	return decimal && /^\d{1,10}(\.\d{1,2})?$/.test(decimal) && Number(decimal) > 0 ? decimal : null
}

function inteiroDigitado(texto: string, minimo: number): number | null {
	const limpo = texto.trim()
	if (!/^-?\d+$/.test(limpo)) return null
	const n = Number(limpo)
	return n >= minimo && n <= INT4 ? n : null
}

export function validarUnidade(v: ValoresDaUnidade): ErrosDe<CampoDaUnidade> {
	const erros: ErrosDe<CampoDaUnidade> = {}
	const texto = (campo: 'bloco' | 'numero' | 'planta', rotulo: string, max: number) => {
		const valor = v[campo].trim()
		if (!valor) erros[campo] = obrigatorio(rotulo)
		else if (valor.length > max)
			erros[campo] = { mensagem: `Use até ${max} caracteres.`, pendencia: `${rotulo} longo demais` }
	}
	texto('bloco', 'Bloco', 32)
	texto('numero', 'Número', 32)
	texto('planta', 'Planta', 120)

	if (!v.andar.trim()) erros.andar = obrigatorio('Andar')
	else if (inteiroDigitado(v.andar, -INT4 - 1) === null)
		erros.andar = { mensagem: 'O andar é um número inteiro, como 7 ou -1.', pendencia: 'Andar inválido' }

	if (!v.quartos.trim()) erros.quartos = { mensagem: 'Informe os quartos.', pendencia: 'Quartos em branco' }
	else if (inteiroDigitado(v.quartos, 0) === null)
		erros.quartos = { mensagem: 'Quartos é um número inteiro, 0 ou mais.', pendencia: 'Quartos inválido' }

	if (!v.metragem.trim()) erros.metragem = obrigatorio('Metragem', 'a')
	else if (metragemDigitada(v.metragem) === null)
		erros.metragem = {
			mensagem: 'Use a área em m², com até duas casas: 78 ou 78,50.',
			pendencia: 'Metragem inválida',
		}

	if (!v.valor.trim()) erros.valor = obrigatorio('Valor')
	else if (decimalDigitado(v.valor) !== null && Number(decimalDigitado(v.valor)) === 0)
		erros.valor = { mensagem: 'O valor da unidade tem de ser maior que zero.', pendencia: 'Valor zerado' }
	else if (valorDigitado(v.valor) === null)
		erros.valor = {
			mensagem: 'Use reais com até dois centavos: 342.000 ou 342.000,50.',
			pendencia: 'Valor inválido',
		}
	return erros
}

/** O corpo de `POST /unidades` e de `PUT /unidades/:id` (sem o id). Só chamar depois de validar. */
export function corpoDaUnidade(empreendimentoId: string, v: ValoresDaUnidade) {
	return {
		empreendimentoId,
		bloco: v.bloco.trim(),
		numero: v.numero.trim(),
		andar: Number(v.andar.trim()),
		planta: v.planta.trim(),
		quartos: Number(v.quartos.trim()),
		metragem: metragemDigitada(v.metragem) as number,
		// String, não número: a API recusa `342000` e aceita `"342000.00"`.
		valor: valorDigitado(v.valor) as string,
	}
}

/** Uma unidade como `GET /empreendimentos-admin/:id/unidades` devolve. */
export interface UnidadeLida {
	id: string
	empreendimentoId: string
	bloco: string
	numero: string
	andar: number
	planta: string
	quartos: number
	metragem: number
	valor: string
	estado: 'DISPONIVEL' | 'EM_NEGOCIACAO' | 'RESERVADA' | 'VENDIDA' | 'BLOQUEADA'
}

const brasileiro = (n: number, casas: number) =>
	n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: 2 })

export function valoresDaUnidade(u: UnidadeLida): ValoresDaUnidade {
	const valor = Number(u.valor)
	return {
		bloco: u.bloco,
		numero: u.numero,
		andar: String(u.andar),
		planta: u.planta,
		quartos: String(u.quartos),
		metragem: brasileiro(u.metragem, 0),
		valor: brasileiro(valor, Number.isInteger(valor) ? 0 : 2),
	}
}

const VENDA_CONGELADA =
	'A venda mantém o VGV registrado na assinatura do contrato: mudar aqui muda só o preço atual da unidade.'

/**
 * O aviso da A10 para a unidade presa a uma negociação; o `EditarUnidade` aceita a troca em qualquer
 * estado. Desde a task 70 a negociação congela o VGV no contrato (`negociacao.vgv`): o contrato
 * reserva a unidade e a entrega a vende (`MOVIMENTO_DE_UNIDADE`, na API), então a reservada e a
 * vendida já têm a venda gravada, e a mudança de preço não chega a ela. A em negociação ainda não
 * assinou: o contrato vai levar o valor que estiver salvo na hora.
 */
const AVISO_DO_VALOR: Partial<Record<UnidadeLida['estado'], string>> = {
	EM_NEGOCIACAO:
		'Esta unidade está em negociação e o contrato ainda não foi assinado. O valor salvo aqui é o que a venda vai registrar na assinatura.',
	RESERVADA: `Esta unidade está reservada: o contrato já foi assinado. ${VENDA_CONGELADA}`,
	VENDIDA: `Esta unidade já foi vendida. ${VENDA_CONGELADA}`,
}

export function avisoDoValorDaUnidade(estado: UnidadeLida['estado']): string | undefined {
	return AVISO_DO_VALOR[estado]
}

const PENDENCIA_DA_DUPLICATA = 'Bloco e número repetidos'

/** O 409 de unidade repetida vira erro no número, que é o que se corrige. */
export function erroDeUnidadeDuplicada(v: ValoresDaUnidade): ErrosDe<CampoDaUnidade> {
	return {
		numero: {
			mensagem: `Já existe a unidade ${v.bloco.trim()} · ${v.numero.trim()} neste empreendimento.`,
			pendencia: PENDENCIA_DA_DUPLICATA,
		},
	}
}

/** O erro do número é o da duplicata (bloco e número), e não um do próprio número? */
export function ehDuplicata(erro: ErroDoCampo | undefined): boolean {
	return erro?.pendencia === PENDENCIA_DA_DUPLICATA
}

/**
 * A leitura da lista de unidades de um empreendimento (A10), na aba Todas. Os formulários voltam a ela
 * depois de salvar e a releem antes de ir, para a lista não abrir sem o que acabou de ser salvo.
 */
export function caminhoDasUnidades(empreendimentoId: string): string {
	return `/hub/admin/imoveis/${empreendimentoId}`
}
