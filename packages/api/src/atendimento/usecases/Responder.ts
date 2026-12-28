import type Anthropic from '@anthropic-ai/sdk'
import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, EstadoConversa, ehDoChat } from '@atendimento/enums'
import type { ApplicationErrors } from '@atendimento/errors'
import {
	BOTAO_PEDIDO,
	type ChamadaDaDuda,
	chamadaDa,
	falaDoBotao,
	ferramentasDoCanal,
	oQueFalta,
	partesDaMensagem,
	partesDaResposta,
	promptDaDuda,
} from '@atendimento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	ChaveDaDuda,
	ConversaRepository,
	InstagramMessenger,
	Llm,
	MensagemRepository,
} from '@atendimento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmpreendimentoRepository } from '@estoque/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisoAoResponsavel } from '../AvisoAoResponsavel'
import { despachar } from './despachar'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EntregarLead } from './EntregarLead'
import { JANELA_DA_META_MS } from './EnviarMensagem'

/** O texto quando a IA falha ou passa do teto (o `TEXTO_SEM_IA` da Larissa). A conversa vai para a equipe. */
export const TEXTO_SEM_IA =
	'Oi! Vou chamar uma pessoa da equipe para cuidar do seu atendimento. Ela responde por aqui.'
/** O mesmo, no chat do site e do app: a tela mostra o botão do WhatsApp embaixo (C-3). */
export const TEXTO_SEM_IA_NO_CHAT =
	'Não consigo responder por aqui agora. A equipe da DW atende você pelo WhatsApp.'
/** O teto de custo da spec: passou, a conversa vai para `COM_PESSOA` (no chat, a resposta é o botão do WhatsApp). */
export const TETO_DE_RESPOSTAS_EM_24H = 40
const UM_DIA_MS = 24 * 60 * 60 * 1000
const HISTORICO_MAXIMO = 30
/** Voltas de ferramenta numa rodada, como na Larissa: segura o laço que não termina. */
const MAXIMO_DE_VOLTAS = 4

export const ResponderInputSchema = z.object({ conversaId: z.uuid() })
export const ResponderOutputSchema = z.object({
	enviadas: z.number().int(),
	/** A pessoa escreveu durante o envio e ficou fora da fila (ver `despachar`): o `Atendente` agenda outra rodada. */
	responderDeNovo: z.literal(true).optional(),
	/** Só no chat, que devolve a resposta na própria requisição (C-2). */
	chat: z.object({ respostas: z.array(z.string()), whatsapp: z.boolean() }).optional(),
})

/** Uma mudança na conversa decidida pela IA. Roda na cópia durante o laço e de novo na conversa travada, ao gravar. */
type Efeito = (conversa: Conversa, agora: Date) => void

interface Rodada {
	texto: string
	efeitos: Efeito[]
	/** As que deram certo, na ordem; vão à auditoria. */
	ferramentas: string[]
	/** Os efeitos do `salvar_qualificacao`, que também estão em `efeitos`. */
	anotacoes: Efeito[]
	/** A IA chamou `entregar_lead` e a qualificação estava completa: o lead nasce na gravação. */
	entregar?: true
	/** Só no chat: a tela mostra o botão do WhatsApp. */
	whatsapp?: true
	/** Por que saiu o texto fixo: o motivo da falha da IA, `vazia` ou `teto`. */
	motivo?: string
}

/** O que a lista de espera mostra (task 130.5); a causa técnica fica na auditoria e no e-mail. */
const motivoDoTextoFixo = (motivo: string) =>
	motivo === 'teto' ? 'Passou do limite de respostas da Duda' : 'A Duda não conseguiu responder'

/**
 * A equipe assume, com o texto fixo. Do que a IA fez fica só o que a pessoa contou: barrar ou encerrar sem uma palavra
 * deixaria a pessoa no silêncio.
 */
const textoFixo = (motivo: string, chat: boolean, anotacoes: Efeito[] = []): Rodada => ({
	texto: chat ? TEXTO_SEM_IA_NO_CHAT : TEXTO_SEM_IA,
	// no chat ninguém da equipe entra na conversa: a Duda continua nela, e a pessoa tem o botão (C-3)
	...(chat ? { whatsapp: true as const } : {}),
	efeitos: chat
		? anotacoes
		: [
				...anotacoes,
				(conversa, agora) => conversa.chamouPessoa(agora, { motivo: motivoDoTextoFixo(motivo) }),
			],
	anotacoes,
	ferramentas: anotacoes.map(() => 'salvar_qualificacao'),
	motivo,
})

/**
 * Uma rodada da Duda (entrega 4): lê a conversa, roda o laço da IA com as ferramentas e responde. Portado do `agente.ts`
 * da Larissa.
 *
 * A IA roda fora da transação (segundos de rede). As ferramentas agem numa cópia da conversa e anotam os efeitos; a
 * gravação trava a conversa, desiste se a equipe entrou ou a pessoa escreveu de novo nesse meio tempo (a fila roda outra
 * rodada), e aplica os efeitos na conversa travada junto com as partes da resposta. O envio sai depois do commit.
 *
 * `publico` porque quem chama é o próprio processo (o `Atendente`), sem sessão: nunca entra em rota.
 */
@injectable()
export class Responder extends Handler<typeof ResponderInputSchema, typeof ResponderOutputSchema> {
	readonly name = 'responder'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = ResponderInputSchema
	readonly outputSchema = ResponderOutputSchema

	/**
	 * As rodadas que chamaram a IA nas últimas 24 h, para o teto contar também a que desistiu e a que a Meta recusou, que
	 * não deixam mensagem no banco.
	 *
	 * shortcut: em memória, zera quando a API reinicia e não soma entre instâncias; as respostas gravadas continuam
	 * contando pelo banco. Se a conta da IA mostrar abuso, vira uma tabela.
	 */
	private rodadasComIa: { conversaId: string; em: Date }[] = []

	constructor(
		private readonly conversas: ConversaRepository,
		private readonly mensagens: MensagemRepository,
		private readonly messenger: InstagramMessenger,
		private readonly llm: Llm,
		private readonly empreendimentos: EmpreendimentoRepository,
		private readonly entregar: EntregarLead,
		private readonly aviso: AvisoAoResponsavel,
		private readonly chave: ChaveDaDuda,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// com a transação de quem chama, a IA e o envio rodariam antes do commit dela
		if (ctx.tx) throw new BaseError<ApplicationErrors>('ENVIO_DENTRO_DE_TRANSACAO')
		const lida = await this.conversas.findById(input.conversaId)
		const historico = lida ? await this.mensagens.recentes(lida.id.value, HISTORICO_MAXIMO) : []
		const ultima = historico.at(-1)
		const atende = lida !== null && (await this.chave.atende(lida))
		if (!lida || !atende || !lida.botFala || ultima?.autor !== AutorMensagem.PESSOA) {
			await this.registrar(ctx, input.conversaId, { resultado: 'nada', estado: lida?.estado ?? '' })
			return { enviadas: 0 }
		}

		const rodada = await this.rodada(lida, historico, new Date())

		const gravada = await this.withTransaction(ctx, async tx => {
			const conversa = await this.conversas.findByContatoForUpdate(lida.canal, lida.contato, tx)
			if (!conversa) throw new Error('a conversa lida nesta rodada sumiu')
			const [agoraUltima] = await this.mensagens.recentes(conversa.id.value, 1, tx)
			const naJanela = Date.now() - ultima.em.getTime() <= JANELA_DA_META_MS
			// a gerente pode ter desligado a Duda enquanto a IA pensava
			const atende = await this.chave.atende(conversa, tx)
			if (!atende || !conversa.botFala || agoraUltima?.id !== ultima.id || !naJanela) {
				await this.registrar(ctx, conversa.id.value, { resultado: 'desistiu', estado: conversa.estado }, tx)
				return null
			}

			const agora = new Date()
			for (const efeito of rodada.efeitos) efeito(conversa, agora)
			const textos = partesDaResposta(rodada.texto).flatMap(parte => partesDaMensagem(parte))
			const partes = textos.map(texto =>
				Mensagem.criar({ conversaId: conversa.id.value, autor: AutorMensagem.BOT, texto }),
			)
			for (const parte of partes) await this.mensagens.registrar(parte, tx)
			await this.conversas.save(conversa, tx)
			const gravada = await this.entregarLead(conversa, rodada, ctx, tx)
			// a rodada passou a conversa para a equipe: o e-mail ao Gabriel, e o reenvio ao subir lê daqui
			const passagem =
				gravada.estado === EstadoConversa.COM_PESSOA && gravada.comPessoaDesde
					? { desde: gravada.comPessoaDesde.toISOString(), motivo: rodada.motivo ?? 'pediu_pessoa' }
					: null

			await this.registrar(
				ctx,
				conversa.id.value,
				{
					resultado: rodada.motivo ? 'texto_fixo' : 'resposta',
					estado: gravada.estado,
					ferramentas: rodada.ferramentas,
					partes: partes.length,
					...(rodada.motivo ? { motivo: rodada.motivo } : {}),
					...(passagem ? { passagem } : {}),
				},
				tx,
			)
			return { conversa: gravada, partes, passagem }
		})
		if (!gravada) return { enviadas: 0 }

		const { conversa, partes, passagem } = gravada
		if (ehDoChat(conversa.canal)) {
			return {
				enviadas: partes.length,
				chat: {
					respostas: partes.map(parte => parte.texto),
					whatsapp: rodada.whatsapp === true || falaDoBotao(rodada.texto),
				},
			}
		}
		// o e-mail sai mesmo se a resposta à pessoa falhar: a conversa já é da equipe
		const avisar = async () => {
			if (passagem) await this.aviso.avisar(conversa, passagem.motivo)
		}
		const { responderDeNovo } = await despachar(
			{
				conversas: this.conversas,
				mensagens: this.mensagens,
				messenger: this.messenger,
				emTransacao: fn => this.withTransaction(ctx, fn),
				aoCorrigirEco: (corrigida, tx) =>
					this.registrar(
						ctx,
						corrigida.id.value,
						{ resultado: 'eco_corrigido', estado: corrigida.estado },
						tx,
					),
			},
			conversa,
			partes,
		).finally(avisar)
		if (!conversa.perfilUsername) await this.guardarPerfil(ctx, conversa)
		// a primeira fala da Duda é o oi, sem pergunta da qualificação (D-39): não gasta tentativa
		const primeiraFala = !historico.some(m => m.autor === AutorMensagem.BOT)
		if (!primeiraFala && !rodada.motivo && rodada.anotacoes.length === 0)
			await this.contarTentativa(ctx, conversa)
		return { enviadas: partes.length, ...(responderDeNovo ? { responderDeNovo: true as const } : {}) }
	}

	/**
	 * O nome e o @ do Instagram, para a esteira e a lista de espera (task 130.5): quem ainda não disse o nome apareceria sem
	 * nenhum. Depois da resposta, para não atrasar a pessoa, e nunca derruba a rodada.
	 */
	private async guardarPerfil(ctx: ExecutionContext, { canal, contato }: Conversa): Promise<void> {
		const lido = await tryCatchAsync(async () => {
			const perfil = await this.messenger.perfil(contato)
			if (!perfil) return
			await this.withTransaction(ctx, async tx => {
				const conversa = await this.conversas.findByContatoForUpdate(canal, contato, tx)
				if (!conversa) return
				conversa.guardarPerfil(perfil)
				await this.conversas.save(conversa, tx)
			})
		})
		if (lido.error) console.error(`[atendimento] perfil não guardado\n${erroParaOLog(lido.error)}`)
	}

	/**
	 * A resposta saiu sem dado novo, com a qualificação por fazer: uma tentativa sem resposta (D-14). Só depois do envio: a
	 * pergunta que a Meta recusou não chegou à pessoa.
	 */
	private async contarTentativa(ctx: ExecutionContext, { canal, contato }: Conversa): Promise<void> {
		await this.withTransaction(ctx, async tx => {
			const conversa = await this.conversas.findByContatoForUpdate(canal, contato, tx)
			if (conversa?.estado !== EstadoConversa.QUALIFICANDO || conversa.qualificacao.completa) return
			conversa.qualificacaoPerguntada()
			await this.conversas.save(conversa, tx)
		})
	}

	/**
	 * O lead da rodada, na mesma transação: o da entrega (`entregar_lead`), ou o da passagem para a equipe de quem já deu
	 * nome e WhatsApp (D-28). Devolve a conversa relida, com o estado e o lead que ficaram.
	 */
	private async entregarLead(conversa: Conversa, rodada: Rodada, ctx: ExecutionContext, tx: Transaction) {
		const conversaId = conversa.id.value
		const { nome, telefone } = conversa.qualificacao
		const daEntrega = rodada.entregar && conversa.estado === EstadoConversa.QUALIFICANDO
		const daPassagem = conversa.estado === EstadoConversa.COM_PESSOA && !conversa.leadId && nome && telefone
		if (!daEntrega && !daPassagem) return conversa
		await this.entregar.execute(
			{ conversaId, ...(daEntrega ? {} : { passagem: true as const }) },
			{ ...ctx, tx },
		)
		const relida = await this.conversas.findByContatoForUpdate(conversa.canal, conversa.contato, tx)
		if (!relida) throw new Error('a conversa da entrega sumiu')
		return relida
	}

	/** Se a conversa ainda pode chamar a IA. Quem pode já entra na conta. */
	private async cabeNoTeto(conversaId: string, agora: Date): Promise<boolean> {
		const desde = new Date(agora.getTime() - UM_DIA_MS)
		this.rodadasComIa = this.rodadasComIa.filter(r => r.em >= desde)
		const chamadas = this.rodadasComIa.filter(r => r.conversaId === conversaId).length
		const respostas = await this.mensagens.respostasDoBotDesde(conversaId, desde)
		if (Math.max(chamadas, respostas) >= TETO_DE_RESPOSTAS_EM_24H) return false
		this.rodadasComIa.push({ conversaId, em: agora })
		return true
	}

	private async rodada(lida: Conversa, historico: Mensagem[], agora: Date): Promise<Rodada> {
		const chat = ehDoChat(lida.canal)
		if (!(await this.cabeNoTeto(lida.id.value, agora))) return textoFixo('teto', chat)
		const copia = Conversa.restore(lida.props())
		const rodada: Rodada = { texto: '', efeitos: [], anotacoes: [], ferramentas: [] }
		try {
			await this.pensar(rodada, copia, historico, agora)
			// a IA não disse nada: ninguém respondeu a pessoa
			return partesDaResposta(rodada.texto).length === 0 ? textoFixo('vazia', chat, rodada.anotacoes) : rodada
		} catch (erro) {
			if (erro instanceof BaseError && erro.code === 'FALHA_DA_IA') {
				return textoFixo((erro.details as { motivo: string }).motivo, chat, rodada.anotacoes)
			}
			throw erro
		}
	}

	/**
	 * O laço: chama a IA, executa as ferramentas, devolve os resultados, até ela responder sem ferramenta. Preenche a
	 * `rodada` aos poucos: se a IA cai no meio, o que ela já anotou fica com quem chamou.
	 */
	private async pensar(rodada: Rodada, copia: Conversa, historico: Mensagem[], agora: Date): Promise<void> {
		const turnos = paraOLlm(historico)
		const sistema = promptDaDuda(copia, agora)
		// só a fala final vai à pessoa: o texto de uma volta com ferramenta é rascunho, que o modelo reescreve depois do
		// resultado (visto no roteiro de 04/12, como na Larissa). O rascunho só sai se a fala final vier vazia
		let rascunho = ''
		let final = ''

		for (let volta = 1; volta <= MAXIMO_DE_VOLTAS + 1; volta++) {
			const resposta = await this.llm.turno({
				sistema,
				historico: turnos,
				ferramentas: ferramentasDoCanal(copia.canal),
				// acabaram as voltas de ferramenta: esta é só para responder a pessoa
				semFerramenta: volta > MAXIMO_DE_VOLTAS,
			})
			const texto = resposta.content.flatMap(bloco => (bloco.type === 'text' ? [bloco.text] : [])).join('')
			const usos = resposta.content.filter(
				(bloco): bloco is Anthropic.Beta.BetaToolUseBlock => bloco.type === 'tool_use',
			)
			if (usos.length === 0) {
				final = texto.trim()
				break
			}
			if (texto.trim()) rascunho = texto.trim()

			const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = []
			for (const uso of usos) resultados.push(await this.executar(uso, copia, rodada, agora))
			// a resposta volta como veio, com os blocos de thinking: o modelo os exige sem mudança na volta seguinte
			turnos.push({ role: 'assistant', content: resposta.content }, { role: 'user', content: resultados })
		}
		rodada.texto = final || rascunho
	}

	private async executar(
		uso: Anthropic.Beta.BetaToolUseBlock,
		copia: Conversa,
		rodada: Rodada,
		agora: Date,
	): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
		const resultado = (content: string, erro = false): Anthropic.Beta.BetaToolResultBlockParam => ({
			type: 'tool_result',
			tool_use_id: uso.id,
			content,
			...(erro ? { is_error: true } : {}),
		})
		const oferecida = ferramentasDoCanal(copia.canal).some(f => f.name === uso.name)
		const chamada = oferecida ? chamadaDa(uso.name, uso.input) : null
		if (!chamada)
			return resultado('ENTRADA_INVALIDA: confira o nome da ferramenta e o formato da entrada.', true)

		const aplicar = (efeito: Efeito) => {
			efeito(copia, agora)
			rodada.efeitos.push(efeito)
		}
		try {
			const texto = await this.ferramenta(chamada, copia, rodada, aplicar)
			if (texto === null) return resultado('IMOVEL_NAO_ENCONTRADO', true)
			rodada.ferramentas.push(chamada.nome)
			return resultado(texto)
		} catch (erro) {
			// a recusa do domínio volta à IA, que segue a conversa: a rodada não cai
			if (erro instanceof BaseError)
				return resultado(`${erro.code} ${JSON.stringify(erro.details ?? {})}`, true)
			throw erro
		}
	}

	private async ferramenta(
		chamada: ChamadaDaDuda,
		copia: Conversa,
		rodada: Rodada,
		aplicar: (efeito: Efeito) => void,
	): Promise<string | null> {
		switch (chamada.nome) {
			case 'listar_imoveis':
				return this.listarImoveis()
			case 'ver_imovel':
				return this.verImovel(chamada.id)
			case 'salvar_qualificacao':
				aplicar(conversa => conversa.qualificar(chamada.qualificacao))
				rodada.anotacoes.push(...rodada.efeitos.slice(-1))
				return `Anotado. ${oQueFalta(copia)}`
			case 'entregar_lead':
				// a conferência na cópia; o lead nasce na gravação, pelo `EntregarLead`
				if (copia.estado !== EstadoConversa.QUALIFICANDO) throw new BaseError('TRANSICAO_INVALIDA')
				if (copia.faltando().length) {
					throw new BaseError('QUALIFICACAO_INCOMPLETA', { falta: oQueFalta(copia) })
				}
				rodada.entregar = true
				if (ehDoChat(copia.canal)) {
					// o WhatsApp que já tinha lead não se liga à conversa e não avisa ninguém (Vigia na #426): o botão é a saída
					// de quem não quer esperar, ou de quem a equipe não vai chamar
					rodada.whatsapp = true
					return 'Pronto: o contato foi passado à equipe da DW. Diga isso e que, para falar agora, é só tocar no botão do WhatsApp embaixo.'
				}
				return 'Pronto: um corretor da DW vai chamar no WhatsApp. Diga isso e mande o app.'
			case 'barrar':
				aplicar(conversa => conversa.barrada(chamada.motivo))
				return 'Feito. Despeça-se com educação e diga que o site e esta conversa continuam abertos.'
			case 'chamar_pessoa':
				if (ehDoChat(copia.canal)) {
					rodada.whatsapp = true
					return BOTAO_PEDIDO
				}
				aplicar((conversa, agora) => conversa.chamouPessoa(agora, { motivo: chamada.motivo }))
				return 'A equipe foi chamada e responde por aqui. Diga isso à pessoa; depois disso você não responde mais.'
			case 'sem_interesse':
				aplicar(conversa => conversa.semInteresse())
				return 'Conversa encerrada. Despeça-se com educação.'
		}
	}

	/** Só os publicados, sem o `valor` do prédio (D-17): a parcela é o único preço que a Duda fala. */
	private async listarImoveis(): Promise<string> {
		const publicados = await this.empreendimentos.list({ publicado: true })
		if (publicados.length === 0) return 'Nenhum empreendimento publicado agora.'
		return JSON.stringify(
			publicados.map(e => ({
				id: e.id.value,
				nome: e.nome,
				bairro: e.endereco.bairro,
				parcela_a_partir_de: e.parcelaAPartirDe,
				quartos: e.quartos,
				metragem: e.metragem,
				entrega: e.entrega,
			})),
		)
	}

	private async verImovel(id: string): Promise<string | null> {
		if (!z.uuid().safeParse(id).success) return null
		const empreendimento = await this.empreendimentos.findById(id)
		if (!empreendimento?.publicado) return null
		return JSON.stringify({
			nome: empreendimento.nome,
			bairro: empreendimento.endereco.bairro,
			cidade: empreendimento.endereco.cidade,
			descricao: empreendimento.descricao,
			caracteristicas: empreendimento.caracteristicas,
			parcela_a_partir_de: empreendimento.parcelaAPartirDe,
			quartos: empreendimento.quartos,
			metragem: empreendimento.metragem,
			entrega: empreendimento.entrega,
		})
	}

	private async registrar(
		ctx: ExecutionContext,
		conversaId: string,
		dados: {
			resultado: string
			estado: string
			ferramentas?: string[]
			partes?: number
			motivo?: string
			passagem?: { desde: string; motivo: string }
		},
		tx?: Transaction,
	): Promise<void> {
		const evento = {
			entidade: 'conversa',
			entidadeId: conversaId,
			clienteId: null,
			dados: { ferramentas: [], partes: 0, ...dados },
		}
		if (tx) return this.auditar(tx, ctx, evento)
		await this.withTransaction(ctx, novaTx => this.auditar(novaTx, ctx, evento))
	}
}

/**
 * O histórico do banco no formato da Messages API: a pessoa é `user`, o bot e a equipe são `assistant` (a equipe marcada
 * com "(equipe) "). Falas seguidas do mesmo lado se juntam, e a conversa começa pela pessoa.
 */
function paraOLlm(historico: Mensagem[]): Anthropic.Beta.BetaMessageParam[] {
	const turnos: { role: 'user' | 'assistant'; content: string }[] = []
	for (const mensagem of historico) {
		const role = mensagem.autor === AutorMensagem.PESSOA ? 'user' : 'assistant'
		const texto = mensagem.autor === AutorMensagem.EQUIPE ? `(equipe) ${mensagem.texto}` : mensagem.texto
		const ultimo = turnos.at(-1)
		if (ultimo?.role === role) ultimo.content += `\n\n${texto}`
		else if (turnos.length > 0 || role === 'user') turnos.push({ role, content: texto })
	}
	return turnos
}
