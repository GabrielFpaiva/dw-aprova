import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	alvoDoEvento,
	autorDoEvento,
	destinoDoEvento,
	leituraDaAcao,
	paresDoEvento,
} from './leituraDaAuditoria'

const evento = (
	acao: string,
	dados: Record<string, unknown> = {},
	cliente: string | null = null,
	entidade = 'interesse',
) => ({
	acao,
	entidade,
	cliente,
	dados,
})

describe('hub · como um evento da auditoria se lê (A12 e as abas Histórico)', () => {
	it('ação conhecida tem título e tipo; desconhecida aparece com o nome, no desenho neutro', () => {
		expect(leituraDaAcao('iniciar_negociacao')).toEqual({
			titulo: 'Negociação iniciada',
			tipo: 'NEGOCIACAO_INICIADA',
		})
		expect(leituraDaAcao('acao_que_nao_existe')).toEqual({
			titulo: 'acao que nao existe',
			tipo: 'CORRESPONDENTE_ATRIBUIDO',
		})
	})

	it('o contato que o app grava se lê pelo título, sem nome nem telefone (task 119, D-3)', () => {
		expect(leituraDaAcao('contato_informado', { repetida: false })).toEqual({
			titulo: 'Contato completado no app',
			tipo: 'TROCA_APROVADA',
		})
	})

	it('o contato que já estava completo (nada gravado) tem título neutro e tipo que não é de troca', () => {
		expect(leituraDaAcao('contato_informado', { repetida: true })).toEqual({
			titulo: 'Dados de contato conferidos no app (nada mudou)',
			tipo: 'CORRESPONDENTE_ATRIBUIDO',
		})
	})

	it('a identidade do celular se lê pelo resultado, sem as notas (spec de 17/11)', () => {
		expect(leituraDaAcao('registrar_identidade', { resultado: 'CONFIRMADO' })).toEqual({
			titulo: 'Identidade confirmada no celular',
			tipo: 'TROCA_APROVADA',
		})
		expect(leituraDaAcao('registrar_identidade', { resultado: 'ROSTO_NAO_CONFIRMADO' })).toEqual({
			titulo: 'Rosto não confirmado no celular',
			tipo: 'ACESSO_NEGADO',
		})
		expect(leituraDaAcao('registrar_identidade', { resultado: 'DOCUMENTO_NAO_CONFIRMADO' })).toEqual({
			titulo: 'Documento da identidade não guardado',
			tipo: 'ACESSO_NEGADO',
		})
	})

	/** Os registros de antes de 17/11 seguem legíveis na trilha. */
	it('a decisão da Didit se lê pelo resultado, sem o motivo de risco; a repetida fica neutra (task 29, frente 4)', () => {
		expect(
			leituraDaAcao('aplicar_decisao_da_identidade', { resultado: 'CONFIRMADO', repetida: false }),
		).toEqual({
			titulo: 'Identidade confirmada no app',
			tipo: 'TROCA_APROVADA',
		})
		expect(
			leituraDaAcao('aplicar_decisao_da_identidade', { resultado: 'ROSTO_NAO_CONFIRMADO', repetida: false })
				.titulo,
		).toBe('Identidade não confirmada no app (rosto)')
		expect(
			leituraDaAcao('aplicar_decisao_da_identidade', { resultado: 'CONFIRMADO', repetida: true }).titulo,
		).toBe('Resultado da confirmação de identidade')
	})

	/**
	 * Anexo B, item 54: ~30 ações apareciam na A12 com o nome cru ("iniciar pdf da simulacao"). O
	 * catálogo das ações auditadas é o `DADOS_POR_ACAO` da API; toda chave dele tem título aqui.
	 */
	it('toda ação do catálogo de auditoria da API tem título próprio', () => {
		const catalogo = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'shared', 'auditoria', 'acoes.ts'),
			'utf-8',
		)
		const inicio = catalogo.indexOf('export const DADOS_POR_ACAO')
		const acoes = [...catalogo.slice(inicio).matchAll(/^\t([a-z_]+): /gm)].map(m => m[1] as string)
		expect(acoes.length).toBeGreaterThan(80)
		const semTitulo = acoes.filter(acao => leituraDaAcao(acao).titulo === acao.replace(/_/g, ' '))
		expect(semTitulo).toEqual([])
	})

	/**
	 * P2 do N4: devolver documento tinha quatro nomes. O correspondente clica "Solicitar correção"
	 * (C03), o e-mail diz "Correção de documento solicitada", e a trilha diz o mesmo.
	 */
	it('a devolução do documento se lê como a correção que o correspondente solicitou', () => {
		expect(leituraDaAcao('devolver_documento').titulo).toBe('Correção de documento solicitada')
	})

	/**
	 * Review da #177: o passo de crédito do app (task 58) se dizia "Jornada liberada no app" em todo
	 * evento. O título diz a liberação só quando a jornada saiu de `CPF_INFORMADO` para outro estado.
	 */
	it('a jornada liberada no app só se lê assim quando saiu de CPF_INFORMADO', () => {
		const acao = 'liberar_jornada_sem_consulta'
		expect(leituraDaAcao(acao, { de: 'CPF_INFORMADO', para: 'PODE_CONTINUAR' }).titulo).toBe(
			'Jornada liberada no app',
		)
		for (const dados of [
			{ de: 'BLOQUEADO_CORRETOR', para: 'BLOQUEADO_CORRETOR' },
			{ de: 'PODE_CONTINUAR', para: 'PODE_CONTINUAR' },
			{ de: 'CPF_INFORMADO', para: 'CPF_INFORMADO' },
			{},
		])
			expect(leituraDaAcao(acao, dados).titulo).toBe('Passo do app depois do CPF')
	})

	/**
	 * Task 29, frente 3: a jornada nasce na verificação do código, e o `iniciar_jornada` não é mais gravado.
	 * O histórico segue dizendo quando ela começou, pelo `jornadaIniciada` do evento da verificação.
	 */
	it('a verificação do código que inicia a jornada se lê "Jornada iniciada no app"', () => {
		const acao = 'verificar_codigo'
		expect(leituraDaAcao(acao, { desafioId: 'd', novo: true, jornadaIniciada: true }).titulo).toBe(
			'Jornada iniciada no app',
		)
		for (const dados of [
			{ desafioId: 'd', novo: false, jornadaIniciada: false },
			{ desafioId: 'd', novo: true },
			{},
		])
			expect(leituraDaAcao(acao, dados).titulo).toBe('Código de acesso confirmado no app')
	})

	it('as ações do atendimento do cliente têm título próprio', () => {
		for (const acao of [
			'registrar_interesse',
			'avancar_interesse',
			'encerrar_interesse',
			'reagendar_visita',
			'cancelar_visita',
			'registrar_desfecho_da_visita',
			'registrar_aceite_da_simulacao',
			'registrar_contrato_assinado',
		])
			expect(leituraDaAcao(acao).titulo).not.toContain('_')
	})

	it('o alvo junta cliente, documento, motivo e a mudança, com os estados legíveis', () => {
		expect(
			alvoDoEvento(evento('devolver_documento', { tipo: 'RG_CPF', motivo: 'Foto borrada' }, 'Ana Paula')),
		).toBe('Ana Paula · documento de identidade (RG, CPF ou carteira de motorista) · Foto borrada')
		expect(
			alvoDoEvento(
				evento('avancar_etapa', { de: 'INICIADA', para: 'FINANCIAMENTO_EM_ANDAMENTO' }, null, 'negociacao'),
			),
		).toBe('Negociação iniciada → Financiamento em andamento')
		expect(alvoDoEvento(evento('avancar_interesse', { unidadeId: 'u1', estado: 'CONTATO_REALIZADO' }))).toBe(
			'contato realizado',
		)
	})

	/** Review da task 105: o estado civil declarado saía sem acento ("uniao estavel"); é o rótulo da A14. */
	it('o estado civil declarado se lê pelo rótulo do cadastro', () => {
		expect(
			alvoDoEvento(
				evento('declarar_estado_civil', { de: 'SOLTEIRO', para: 'UNIAO_ESTAVEL' }, 'Ana Paula', 'cliente'),
			),
		).toBe('Ana Paula · Solteiro(a) → União estável')
		expect(
			alvoDoEvento(evento('declarar_estado_civil', { de: null, para: 'VIUVO' }, 'Ana Paula', 'cliente')),
		).toBe('Ana Paula · para Viúvo(a)')
	})

	/** Task 106 (C-D3): o cliente declara pelo app; a A12 lê o título, o alvo e o autor com texto, nunca "Sistema" nem a ação crua. */
	it('o estado civil que o próprio cliente declarou no app tem título, alvo e autor com texto', () => {
		expect(leituraDaAcao('declarar_estado_civil')).toEqual({
			titulo: 'Estado civil declarado',
			tipo: 'CORRESPONDENTE_ATRIBUIDO',
		})
		expect(
			alvoDoEvento(evento('declarar_estado_civil', { de: null, para: 'CASADO' }, 'Ana Paula', 'cliente')),
		).toBe('Ana Paula · para Casado(a)')
		// a distribuição automática (21/12): os passos da rotina dela levam o nome dela
		expect(
			autorDoEvento({
				autor: null,
				papel: null,
				autorTipo: 'SISTEMA',
				acao: 'enviar_lead_pela_distribuicao',
			}),
		).toEqual({ nome: 'Distribuição automática', perfil: null })
		expect(
			autorDoEvento({ autor: null, papel: null, autorTipo: 'SISTEMA', acao: 'rodar_rotina_diaria' }).nome,
		).toBe('Sistema')
		expect(autorDoEvento({ autor: null, papel: null, autorTipo: 'CLIENTE' })).toEqual({
			nome: 'Cliente',
			perfil: 'pelo app',
		})
	})

	/** Task 70: o contrato grava a venda, e a G05 ganha o percentual da comissão, que é texto e não dia. */
	it('o contrato diz o VGV e a comissão; a G05 diz o percentual antes e depois', () => {
		const contrato = (dados: Record<string, unknown>) =>
			alvoDoEvento(
				evento(
					'avancar_etapa',
					{ de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CONTRATO_ASSINADO', ...dados },
					null,
					'negociacao',
				),
			)
		expect(contrato({ vgv: '335000.00', comissaoPercentual: '5.50', comissao: '18425.00' })).toBe(
			'Financiamento em andamento → Contrato assinado · VGV R$ 335.000 · comissão R$ 18.425 (5,5%)',
		)
		expect(contrato({ vgv: '335000.00', comissaoPercentual: null, comissao: null })).toBe(
			'Financiamento em andamento → Contrato assinado · VGV R$ 335.000 · sem comissão',
		)
		// o histórico do corretor chega sem os campos da comissão (review da #188): nem valor, nem "sem comissão"
		expect(contrato({ vgv: '335000.00' })).toBe(
			'Financiamento em andamento → Contrato assinado · VGV R$ 335.000',
		)
		const regras = (antes: Record<string, unknown>, depois: Record<string, unknown>) =>
			alvoDoEvento(evento('editar_regras_operacionais', { antes, depois }, null, 'regra_operacional'))
		expect(regras({ comissaoPercentual: null }, { comissaoPercentual: '5.50' })).toBe(
			'comissão sobre o VGV sem percentual → 5,5%',
		)
		expect(
			regras(
				{ comissaoPercentual: '5.50', processoParadoDias: 10 },
				{ comissaoPercentual: null, processoParadoDias: 12 },
			),
		).toBe('comissão sobre o VGV 5,5% → sem percentual, processo parado 10 → 12 dias')
	})

	/** Task 73: a meta do corretor no mês, com o antes e o depois; nulo é sem meta. */
	it('a meta de vendas diz o mês e o antes e o depois', () => {
		const meta = (de: number | null, para: number | null) =>
			alvoDoEvento(evento('definir_meta', { corretorId: 'c1', mes: '2026-10', de, para }, null, 'usuario'))
		expect(meta(null, 4)).toBe('meta de outubro de 2026: sem meta → 4 vendas')
		expect(meta(4, 6)).toBe('meta de outubro de 2026: 4 → 6 vendas')
		expect(meta(1, null)).toBe('meta de outubro de 2026: 1 venda → sem meta')
		expect(leituraDaAcao('definir_meta', {}).titulo).toBe('Meta de vendas definida')
	})

	/**
	 * Review das telas do Gerente: a saída do correspondente passou a levar os processos (item 43), e a
	 * A12 dizia "carteira para Rodrigo" — o correspondente não tem carteira. E a edição de unidade
	 * passou a gravar o antes e depois (item 41), que a trilha não mostrava: o valor anterior de uma
	 * unidade vendida só existia no banco.
	 */
	it('a saída do correspondente diz os processos, e a do corretor a carteira', () => {
		const desativar = (dados: Record<string, unknown>) =>
			alvoDoEvento(evento('desativar_usuario', { ativo: false, ...dados }, null, 'usuario'))
		expect(desativar({ destinoId: 'd', destinoNome: 'Rodrigo', processoIds: ['p1', 'p2', 'p3'] })).toBe(
			'3 processos para Rodrigo',
		)
		expect(desativar({ destinoId: 'd', destinoNome: 'Rodrigo', processoIds: ['p1'] })).toBe(
			'1 processo para Rodrigo',
		)
		expect(desativar({ destinoId: 'd', destinoNome: 'Bruno' })).toBe('carteira para Bruno')
	})

	/** Task 63: o envio do lead ao corretor e a carteira que leva o lead da captura. */
	it('o envio do lead diz para quem; a transferência conta o lead da captura só quando houve', () => {
		expect(leituraDaAcao('enviar_lead').titulo).toBe('Lead enviado para aceite')
		expect(leituraDaAcao('aceitar_lead').titulo).toBe('Lead aceito')
		expect(leituraDaAcao('recusar_lead').titulo).toBe('Lead recusado')
		expect(
			alvoDoEvento(
				evento(
					'enviar_lead',
					{ envioId: 'e1', corretorId: 'c1', corretorNome: 'Rafael', expiraEm: 'x' },
					null,
					'lead',
				),
			),
		).toBe('para Rafael')
		// task 118: a gerente que envia o lead a si mesma o assume na hora, sem o "para X"
		const assumido = {
			envioId: 'e1',
			corretorId: 'g1',
			corretorNome: 'Gabriela',
			aceitoNaHora: true,
			deId: 'c9',
		}
		expect(leituraDaAcao('enviar_lead', assumido).titulo).toBe('Lead assumido pelo Gerente')
		expect(leituraDaAcao('enviar_lead', { ...assumido, aceitoNaHora: false }).titulo).toBe(
			'Lead enviado para aceite',
		)
		expect(alvoDoEvento(evento('enviar_lead', assumido, null, 'lead'))).toBe('lead')
		expect(alvoDoEvento(evento('enviar_lead', assumido, 'Ana Paula', 'lead'))).toBe('Ana Paula')
		expect(
			alvoDoEvento(evento('enviar_lead', { ...assumido, aceitoNaHora: undefined }, 'Ana Paula', 'lead')),
		).toBe('para Gabriela · Ana Paula')
		// o cliente que passou a ser de quem registrou (a gerente, task 118)
		for (const acao of ['iniciar_negociacao', 'registrar_interesse_do_corretor']) {
			expect(alvoDoEvento(evento(acao, { clienteAssumido: true }, 'Ana Paula'))).toBe(
				'Ana Paula · o cliente passou a ser de quem registrou',
			)
			expect(alvoDoEvento(evento(acao, { clienteAssumido: false }, 'Ana Paula'))).toBe('Ana Paula')
			expect(alvoDoEvento(evento(acao, {}, 'Ana Paula'))).toBe('Ana Paula')
		}
		const transferir = (dados: Record<string, unknown>) =>
			alvoDoEvento(
				evento(
					'transferir_carteira',
					{ origemNome: 'Ana', destinoNome: 'Bruno', clientes: 2, ...dados },
					null,
					'usuario',
				),
			)
		expect(transferir({})).toBe('Ana → Bruno · 2 clientes')
		expect(transferir({ leads: 0 })).toBe('Ana → Bruno · 2 clientes')
		expect(transferir({ leads: 1 })).toBe('Ana → Bruno · 2 clientes · 1 lead da captura')
	})

	/**
	 * Review da #256 (Codex): o "Redistribuir" pela linha gravava só ids, e a A12 mostrava "Processos
	 * redistribuídos" sem alvo. O evento novo traz os nomes da época; o de antes, sem nome, fica com o alvo genérico.
	 */
	it('a redistribuição de processos diz quantos, de quem e para quem', () => {
		const redistribuir = (dados: Record<string, unknown>) =>
			alvoDoEvento(evento('redistribuir_processos', dados, null, 'usuario'))
		expect(
			redistribuir({
				processoIds: ['p1', 'p2'],
				origemId: 'o',
				origemNome: 'Rodrigo',
				destinoNome: 'Fernanda',
			}),
		).toBe('Rodrigo → Fernanda · 2 processos')
		expect(redistribuir({ processoIds: ['p1'], destinoNome: 'Fernanda' })).toBe('1 processo para Fernanda')
		// o evento de antes, sem nome: o alvo genérico da entidade, como hoje
		expect(redistribuir({ processoIds: ['p1'] })).toBe('usuário')
	})

	it('a edição de unidade tem título e mostra o estado e o antes e depois do que mudou', () => {
		expect(leituraDaAcao('editar_unidade').titulo).toBe('Unidade editada')
		expect(
			alvoDoEvento(
				evento(
					'editar_unidade',
					{
						empreendimentoId: 'e1',
						bloco: 'A',
						numero: '101',
						estado: 'VENDIDA',
						alteracoes: {
							valor: { de: '210000.00', para: '250000.50' },
							metragem: { de: 48, para: 48.5 },
							empreendimentoId: { de: 'e0', para: 'e1' },
						},
					},
					null,
					'unidade',
				),
			),
		).toBe(
			'unidade 101 do bloco A · vendida · valor R$ 210.000 → R$ 250.000,50, metragem 48 → 48,5 m², empreendimento trocado',
		)
		// evento de antes de 29/09, sem estado nem alterações
		expect(
			alvoDoEvento(
				evento('editar_unidade', { empreendimentoId: 'e1', bloco: 'A', numero: '101' }, null, 'unidade'),
			),
		).toBe('unidade 101 do bloco A')
	})

	it('sem nada para dizer, o alvo é a entidade, pelo nome e nunca pelo identificador cru', () => {
		expect(alvoDoEvento(evento('iniciar_jornada'))).toBe('interesse')
		expect(alvoDoEvento(evento('avancar_etapa_bancaria', {}, null, 'processo_caixa'))).toBe('financiamento')
		expect(alvoDoEvento(evento('pedir_copia', {}, null, 'pedido_titular'))).toBe('pedido do titular')
		expect(alvoDoEvento(evento('x', {}, null, 'regra_operacional'))).toBe('regras operacionais')
		// a E7 (task 106) passou a gravar `pre_analise`: sem rótulo, a linha da trilha saía sem complemento
		expect(alvoDoEvento(evento('atribuir_pre_analise', {}, null, 'pre_analise'))).toBe('pré-análise')
		expect(alvoDoEvento(evento('x', {}, null, 'entidade_nova'))).not.toContain('_')
	})

	/** Anexo B, item 8: a A12 e as abas Histórico escreviam o enum cru, e o último "caixa" visível. */
	describe('nenhum enum cru nem "Caixa" no alvo', () => {
		const semEnumCru = (texto: string) => {
			expect(texto).not.toMatch(/[A-Z]{2,}_|_[a-z]/)
			expect(texto.toLowerCase()).not.toContain('caixa')
		}

		it('a etapa do processo sai com o rótulo da etapa bancária', () => {
			const emAnalise = alvoDoEvento(
				evento('avancar_etapa_bancaria', { etapa: 'EM_ANALISE' }, null, 'processo_caixa'),
			)
			const enviada = alvoDoEvento(
				evento(
					'registrar_envio_a_caixa',
					{ etapa: 'DOCUMENTACAO_ENVIADA', protocolo: 'x' },
					null,
					'processo_caixa',
				),
			)

			expect(emAnalise).toBe('Em análise')
			expect(enviada).toBe('Enviado')
			semEnumCru(emAnalise)
			semEnumCru(enviada)
		})

		it('a etapa da negociação sai com o rótulo da negociação', () => {
			expect(
				alvoDoEvento(evento('avisar_desistencia', { etapa: 'IMOVEL_ENTREGUE' }, null, 'negociacao')),
			).toBe('Imóvel entregue')
			expect(
				alvoDoEvento(
					evento('cancelar_negociacao', { de: 'CONTRATO_ASSINADO', para: 'CANCELADA' }, null, 'negociacao'),
				),
			).toBe('Contrato assinado → Cancelada')
		})

		/** Task 68: o pós-conformidade (prefeitura, nota, pagamento) sai com a etapa e o valor legíveis. */
		it('o financeiro sai com a etapa, o valor e a forma legíveis', () => {
			const nota = alvoDoEvento(
				evento(
					'registrar_nota_emitida',
					{ etapa: 'NOTA_EMITIDA', valor: '4500.00' },
					'Ana Paula',
					'financeiro',
				),
			)
			const pagamento = alvoDoEvento(
				evento(
					'registrar_pagamento',
					{ etapa: 'PAGAMENTO_EFETUADO', valor: '4500.50', forma: 'TRANSFERENCIA' },
					null,
					'financeiro',
				),
			)

			expect(nota).toBe('Ana Paula · Nota emitida · R$ 4.500')
			expect(pagamento).toBe('Pagamento efetuado · R$ 4.500,50 · por transferência')
			semEnumCru(nota)
			semEnumCru(pagamento)
			expect(leituraDaAcao('encerrar_financeiro').titulo).toBe('Financeiro encerrado')
			expect(autorDoEvento({ autor: 'Fernanda', papel: 'FINANCEIRO' })).toEqual({
				nome: 'Fernanda',
				perfil: 'Financeiro',
			})
		})

		it('a finalidade do download não fala em Caixa', () => {
			const alvo = alvoDoEvento(
				evento('baixar_documento', { tipo: 'RG_CPF', finalidade: 'ENVIAR_CAIXA' }, 'Ana Paula', 'documento'),
			)

			expect(alvo).toBe(
				'Ana Paula · documento de identidade (RG, CPF ou carteira de motorista) · para enviar ao banco',
			)
			semEnumCru(alvo)
			expect(
				alvoDoEvento(evento('baixar_documento', { finalidade: 'ANEXAR_EXIGENCIA' }, null, 'documento')),
			).toBe('para anexar a uma exigência')
		})

		/**
		 * Review dos textos P0: o motivo da recusa de pedido do titular é enum (`MotivoRecusa`), e saía
		 * cru na A12 e no Histórico do cliente — "PROCESSO_NA_CAIXA", o "Caixa" que o item 8 dava por
		 * extinto. O motivo livre (devolução, cancelamento) continua como foi escrito.
		 */
		it('o motivo da recusa do pedido do titular sai com o rótulo da A16', () => {
			const alvo = alvoDoEvento(
				evento(
					'recusar_pedido_titular',
					{ tipo: 'ELIMINACAO', motivo: 'PROCESSO_NA_CAIXA', email: 'ana@exemplo.com' },
					'Ana Paula',
					'pedido_titular',
				),
			)

			expect(alvo).toBe('Ana Paula · Processo de financiamento em análise')
			semEnumCru(alvo)
			expect(
				alvoDoEvento(evento('devolver_documento', { motivo: 'PROCESSO_NA_CAIXA' }, null, 'documento')),
			).toBe('PROCESSO_NA_CAIXA')
		})

		it('o papel trocado sai legível, e o estado com acento', () => {
			expect(
				alvoDoEvento(evento('editar_permissoes', { de: 'CORRETOR', para: 'GERENTE' }, null, 'usuario')),
			).toBe('Corretor → Gerente')
			// Task 59: o evento de antes da 0048 guardou `DONO`.
			expect(
				alvoDoEvento(evento('editar_permissoes', { de: 'DONO', para: 'CORRETOR' }, null, 'usuario')),
			).toBe('Gerente → Corretor')
			expect(
				alvoDoEvento(evento('liberar_unidade', { de: 'BLOQUEADA', para: 'DISPONIVEL' }, null, 'unidade')),
			).toBe('bloqueada → disponível')
		})
	})

	it('o autor: a pessoa com o papel legível; sem pessoa, o cliente pelo app ou o sistema', () => {
		expect(autorDoEvento({ autor: 'Ana Corretora', papel: 'CORRETOR', autorTipo: 'USUARIO' })).toEqual({
			nome: 'Ana Corretora',
			perfil: 'Corretor',
		})
		// Task 59: a trilha guarda o papel da época, e o `DONO` de antes da 0048 é o Gerente de hoje.
		expect(autorDoEvento({ autor: 'Ana Lima', papel: 'DONO', autorTipo: 'USUARIO' })).toEqual({
			nome: 'Ana Lima',
			perfil: 'Gerente',
		})
		expect(autorDoEvento({ autor: null, papel: null, autorTipo: 'CLIENTE' })).toEqual({
			nome: 'Cliente',
			perfil: 'pelo app',
		})
		expect(autorDoEvento({ autor: null, papel: null, autorTipo: 'SISTEMA' })).toEqual({
			nome: 'Sistema',
			perfil: null,
		})
	})

	/** Review do Codex na #173: "FGTS" virava "fGTS". Sigla inteira fica como está. */
	it('o nome do documento que é só sigla fica em maiúsculas', () => {
		expect(alvoDoEvento(evento('baixar_documento', { tipo: 'FGTS' }, 'Ana Paula'))).toBe('Ana Paula · FGTS')
	})

	/** Task 75: o vínculo do lead da captura ao cliente diz se o cliente nasceu ou se os leads se uniram. */
	it('o vínculo do lead da captura diz o que aconteceu com o cliente', () => {
		expect(leituraDaAcao('vincular_lead').titulo).toBe('Lead da captura vinculado ao cliente')
		const vinculo = (dados: Record<string, unknown>) =>
			alvoDoEvento(evento('vincular_lead', { leadDaCapturaId: 'l', ...dados }, 'Ana', 'lead'))
		expect(vinculo({ clienteNovo: true, fundido: false })).toBe('Ana · cliente cadastrado pelo CPF')
		expect(vinculo({ clienteNovo: false, fundido: true })).toBe('Ana · unido ao lead que o cliente já tinha')
		expect(vinculo({ clienteNovo: false, fundido: false })).toBe('Ana')
	})

	/** Task 62: a triagem e a delegação, com o rótulo das telas; a devolução na saída do correspondente. */
	it('a triagem se lê pelo rótulo, e a delegação diz para quem', () => {
		expect(leituraDaAcao('triar_lead').titulo).toBe('Lead triado')
		expect(
			alvoDoEvento(evento('triar_lead', { triagem: 'NOME_LIMPAVEL', delegada: false }, 'Ana', 'lead')),
		).toBe('Ana · Pendente')
		expect(alvoDoEvento(evento('triar_lead', { triagem: 'NOME_SUJO', delegada: true }, null, 'lead'))).toBe(
			'Com restrição · pelo correspondente',
		)
		expect(
			alvoDoEvento(
				evento('delegar_triagem', { correspondenteId: 'x', correspondenteNome: 'Rodrigo' }, null, 'lead'),
			),
		).toBe('para Rodrigo')
		expect(
			alvoDoEvento(
				evento('desativar_usuario', { ativo: false, triagensDevolvidas: ['a', 'b'] }, null, 'usuario'),
			),
		).toBe('2 triagens voltaram ao Gerente')
		expect(
			alvoDoEvento(
				evento(
					'editar_permissoes',
					{ de: 'CORRESPONDENTE', para: 'CORRETOR', triagensDevolvidas: ['a'] },
					null,
					'usuario',
				),
			),
		).toBe('Correspondente → Corretor · 1 triagem voltou ao Gerente')
	})

	/** Task 71: o follow-up mensal, com o motivo pelo rótulo (não o enum cru) e o dia civil. */
	it('o follow-up se lê pelo desfecho, pelo dia e pelo motivo com rótulo', () => {
		expect(leituraDaAcao('registrar_contato_do_follow_up').titulo).toBe('Contato do follow-up registrado')
		expect(leituraDaAcao('avisar_follow_up_do_dia').titulo).toBe('Follow-up do dia avisado')
		expect(
			alvoDoEvento(
				evento(
					'registrar_contato_do_follow_up',
					{ desfecho: 'PROXIMO', proximoContatoEm: '2026-11-29', contatos: 1 },
					'Ana',
					'follow_up',
				),
			),
		).toBe('Ana · próximo contato em 29/11/2026')
		expect(
			alvoDoEvento(
				evento(
					'registrar_contato_do_follow_up',
					{ desfecho: 'SEM_INTERESSE', proximoContatoEm: null, contatos: 2 },
					null,
					'follow_up',
				),
			),
		).toBe('encerrado · sem interesse')
		expect(
			alvoDoEvento(
				evento(
					'avisar_follow_up_do_dia',
					{ proximoContatoEm: '2026-10-30', motivo: 'CREDITO_RECUSADO', corretorId: null, atrasado: true },
					'Ana',
					'follow_up',
				),
			),
		).toBe('Ana · crédito recusado · atrasado desde 30/10/2026')
		expect(
			alvoDoEvento(
				evento(
					'cancelar_negociacao',
					{
						de: 'INICIADA',
						para: 'CANCELADA',
						motivo: 'parcela alta',
						processoId: null,
						followUpId: 'f',
						followUpNovo: true,
					},
					null,
					'negociacao',
				),
			),
		).toContain('follow-up em 30 dias')
		expect(
			alvoDoEvento(
				evento(
					'registrar_analise_de_credito',
					{ etapa: 'CREDITO_NAO_APROVADO', resultado: 'RECUSADO', followUpId: 'f', followUpNovo: false },
					null,
					'processo_caixa',
				),
			),
		).toContain('o follow-up que já havia continua')
		// o motivo que o site ainda não conhece sai legível
		expect(
			alvoDoEvento(
				evento(
					'avisar_follow_up_do_dia',
					{ proximoContatoEm: '2026-10-30', motivo: 'MOTIVO_NOVO', corretorId: null, atrasado: false },
					null,
					'follow_up',
				),
			),
		).toBe('motivo novo · contato de 30/10/2026')
	})
})

/** Task 28 (decisão de 12/10): o painel do evento mostra o que a trilha gravou, sem nada além. */
describe('hub · detalhe de um evento da auditoria (A12.1)', () => {
	it('cada dado vira um par; a chave conhecida tem rótulo, a nova sai com o nome cru', () => {
		expect(
			paresDoEvento({
				entidade: 'documento',
				dados: { motivo: 'renda por extrato', protocolo: '8.7654.3210', chaveNova: 'x' },
			}),
		).toEqual([
			{ rotulo: 'Motivo', valor: 'renda por extrato' },
			{ rotulo: 'Protocolo', valor: '8.7654.3210' },
			{ rotulo: 'chaveNova', valor: 'x' },
		])
	})

	it('as chaves da task 118 saem com rótulo em português, nenhuma com o nome cru', () => {
		const pares = paresDoEvento({
			entidade: 'lead',
			dados: { corretorId: 'c1', deId: 'c9', aceitoNaHora: true, clienteAssumido: false },
		})
		expect(pares).toEqual([
			{ rotulo: 'Corretor (id)', valor: 'c1' },
			{ rotulo: 'De (id)', valor: 'c9' },
			{ rotulo: 'Assumido na hora', valor: 'Sim' },
			{ rotulo: 'Cliente assumido', valor: 'Não' },
		])
		for (const chave of ['deId', 'aceitoNaHora', 'clienteAssumido'])
			expect(pares.map(p => p.rotulo)).not.toContain(chave)
	})

	it('os valores saem legíveis: código pelo rótulo da tela, sim e não, vazio como travessão, lista', () => {
		expect(
			paresDoEvento({
				entidade: 'negociacao',
				dados: {
					de: 'EM_NEGOCIACAO',
					ativo: false,
					descricao: null,
					vazio: '',
					clientes: 12,
					etapas: ['UM', 'DOIS'],
				},
			}).map(p => p.valor),
		).toEqual(['Em negociação', 'Não', '—', '—', '12', 'Um, Dois'])
	})

	/** Task 106.5, E-3b: a atribuição do Gerente tem título, e os `dados` dizem a quem o acesso foi dado. */
	it('a atribuição da pré-análise órfã se lê com título e com o acesso dado', () => {
		const X = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
		expect(leituraDaAcao('atribuir_pre_analise').titulo).toBe('Pré-análise atribuída pelo Gerente')
		expect(
			paresDoEvento({
				entidade: 'pre_analise',
				dados: { preAnalise: { correspondenteAntes: null, correspondenteDepois: X } },
			}),
		).toEqual([{ rotulo: 'Pré-análise', valor: 'acesso dado a 3f1a9c62…', inteiro: X }])
	})

	/** Task 106.5, E-12: quem tinha e quem ficou com o acesso da pré-análise, em português e não em JSON. */
	it('a troca da pré-análise se lê pelo acesso: dado, encerrado, trocado, mantido e órfã', () => {
		const X = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
		const Y = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'
		const ler = (preAnalise: Record<string, unknown>) =>
			paresDoEvento({ entidade: 'jornada', dados: { preAnalise } })[0]
		expect(ler({ correspondenteAntes: null, correspondenteDepois: X })).toEqual({
			rotulo: 'Pré-análise',
			valor: 'acesso dado a 3f1a9c62…',
			inteiro: X,
		})
		expect(ler({ correspondenteAntes: X, correspondenteDepois: null })).toEqual({
			rotulo: 'Pré-análise',
			valor: 'acesso de 3f1a9c62… encerrado',
			inteiro: X,
		})
		expect(ler({ correspondenteAntes: X, correspondenteDepois: Y })).toEqual({
			rotulo: 'Pré-análise',
			valor: 'acesso passou de 3f1a9c62… para 4e8f1a53…',
			inteiro: `${X} → ${Y}`,
		})
		expect(ler({ correspondenteAntes: X, correspondenteDepois: X })).toEqual({
			rotulo: 'Pré-análise',
			valor: 'segue com 3f1a9c62…',
			inteiro: X,
		})
		expect(ler({ correspondenteAntes: null, correspondenteDepois: null })).toEqual({
			rotulo: 'Pré-análise',
			valor: 'sem correspondente com acesso',
		})
		expect(ler({ correspondenteAntes: null, correspondenteDepois: null, ficouOrfa: true })).toEqual({
			rotulo: 'Pré-análise',
			valor: 'ficou sem correspondente: o Gerente atribui',
		})
		expect(paresDoEvento({ entidade: 'usuario', dados: { preAnalisesOrfas: [X] } })[0]?.rotulo).toBe(
			'Pré-análises sem correspondente (clientes)',
		)
	})

	it('a decisão do correspondente no onboarding mostra o desfecho e a troca da pré-análise (A12)', () => {
		const X = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
		expect(
			paresDoEvento({
				entidade: 'documento',
				dados: {
					tipo: 'RG_CPF',
					situacao: 'APROVADO',
					desfecho: 'APROVADA',
					preAnalise: { correspondenteAntes: X, correspondenteDepois: null },
				},
			}).map(p => [p.rotulo, p.valor]),
		).toEqual([
			['Tipo', 'Rg cpf'],
			['Situação', 'Aprovado'],
			['Desfecho', 'APROVADA'],
			['Pré-análise', 'acesso de 3f1a9c62… encerrado'],
		])
	})

	it('a saída do correspondente diz quantas pré-análises ficaram sem correspondente', () => {
		const sair = (acao: string, dados: Record<string, unknown>) =>
			alvoDoEvento(evento(acao, dados, null, 'usuario'))
		expect(sair('desativar_usuario', { ativo: false, preAnalisesOrfas: ['c1'] })).toBe(
			'1 pré-análise ficou sem correspondente',
		)
		expect(
			sair('editar_permissoes', { de: 'CORRESPONDENTE', para: 'CORRETOR', preAnalisesOrfas: ['c1', 'c2'] }),
		).toBe('Correspondente → Corretor · 2 pré-análises ficaram sem correspondente')
	})

	it('id cru sai encurtado, com o inteiro à parte para quem precisa', () => {
		expect(
			paresDoEvento({ entidade: 'usuario', dados: { destinoId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731' } }),
		).toEqual([
			{ rotulo: 'Destino (id)', valor: '3f1a9c62…', inteiro: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731' },
		])
	})

	it('data sai com dia e hora; objeto, como texto', () => {
		const [quando, mudanca] = paresDoEvento({
			entidade: 'regra_operacional',
			dados: { expiraEm: new Date('2026-10-12T12:51:00Z'), depois: { prazo: 3 } },
		})
		expect(quando).toEqual({ rotulo: 'Expira em', valor: '12/10/2026 · 09:51' })
		expect(mudanca).toEqual({ rotulo: 'Depois', valor: '{"prazo":3}' })
	})

	/**
	 * Review da #257: só as chaves de código viram rótulo. Texto livre e identificador em maiúsculas saem como
	 * a trilha gravou; o banco sai pelo nome dele.
	 */
	it('maiúsculas fora das chaves de código saem como foram gravadas', () => {
		expect(
			paresDoEvento({
				entidade: 'processo_caixa',
				dados: { protocolo: 'ABC123', motivo: 'FGTS', banco: 'BANCO_DO_BRASIL', etapa: 'EM_ANALISE' },
			}).map(p => p.valor),
		).toEqual(['ABC123', 'FGTS', 'Banco do Brasil', 'Em análise'])
	})

	it('sem dado, nenhum par', () => {
		expect(paresDoEvento({ entidade: 'cliente', dados: {} })).toEqual([])
	})

	it('o registro leva à tela dele quando ela existe para o Gerente', () => {
		const ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
		expect(destinoDoEvento({ entidade: 'negociacao', entidadeId: ID })).toEqual({
			rotulo: 'Abrir a negociação',
			href: `/dwhub/negociacoes/${ID}`,
		})
		expect(destinoDoEvento({ entidade: 'cliente', entidadeId: ID })?.href).toBe(`/dwhub/clientes/${ID}`)
		// review da #257: a C02 e a C03 são só do correspondente; o Gerente cairia no "sem permissão"
		expect(destinoDoEvento({ entidade: 'processo_caixa', entidadeId: ID })).toBeNull()
		expect(destinoDoEvento({ entidade: 'documento', entidadeId: ID })).toBeNull()
		expect(destinoDoEvento({ entidade: 'pedido_titular', entidadeId: ID })?.href).toBe(
			`/dwhub/pedidos-do-titular/${ID}`,
		)
		expect(destinoDoEvento({ entidade: 'usuario', entidadeId: ID })).toBeNull()
		expect(destinoDoEvento({ entidade: 'regra_operacional', entidadeId: 'unica' })).toBeNull()
	})
})

/** O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12). */
describe('hub · o forçar de etapa na trilha', () => {
	it('o avanço diz o motivo, o de → para, as puladas e a segunda leva por fora, sem repetir a etapa', () => {
		const e = evento(
			'forcar_etapa',
			{
				entidade: 'processo_caixa',
				de: 'DOCUMENTOS_RECEBIDOS',
				para: 'DOCUMENTACAO_ENVIADA',
				direcao: 'AVANCAR',
				puladas: ['ANALISE_CREDITO', 'SIMULACAO', 'AGUARDANDO_ASSINATURA'],
				desfeitos: [],
				motivo: 'Feito por fora',
				etapa: 'DOCUMENTACAO_ENVIADA',
				semSegundaLeva: true,
			},
			'Ana',
			'processo_caixa',
		)
		expect(leituraDaAcao(e.acao, e.dados).titulo).toBe('Etapa avançada pela gerente')
		expect(alvoDoEvento(e)).toBe(
			'Ana · Feito por fora · Documentos → Enviado · 3 etapas feitas por fora · documentos conferidos por fora',
		)
	})

	it('a volta troca o título e conta os marcos desfeitos', () => {
		const dados = {
			entidade: 'processo_caixa',
			de: 'EM_ANALISE',
			para: 'SIMULACAO',
			direcao: 'VOLTAR',
			puladas: ['AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA'],
			desfeitos: ['ACEITE', 'ENVIO'],
			motivo: 'Banco mudou',
			etapa: 'SIMULACAO',
		}
		expect(leituraDaAcao('forcar_etapa', dados).titulo).toBe('Etapa voltada pela gerente')
		expect(alvoDoEvento(evento('forcar_etapa', dados, null, 'processo_caixa'))).toBe(
			'Banco mudou · Em análise → Simulação · 2 marcos desfeitos',
		)
	})
})
