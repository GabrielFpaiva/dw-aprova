import type { TitularDoPedido } from '@titular/entities'

/**
 * Tudo o que o Hub guarda sobre um titular, para a cópia dos dados (LGPD, entrega 2; P.O. 4.1:
 * "tudo, inclusive quem acessou os documentos"). Uma seção por assunto, na ordem em que o titular
 * viveu o processo; seção vazia é `[]`, e o PDF escreve "nada registrado" — seção sumida pareceria
 * dado escondido.
 *
 * O que **não** entra, de propósito: `dados` da auditoria (é interno), token de aparelho, comentário
 * interno do pedido, notificações da equipe. O PDF diz isso numa nota.
 *
 * Não há Mock: a leitura é a consulta, e um mock provaria o mock (como `LeiturasDoHub`).
 */
export interface DadosDoTitular {
	cadastro: {
		nome: string | null
		/** Nulo no lead da página de captura (task 75), que deixou só o nome e o WhatsApp. */
		cpf: string | null
		email: string | null
		telefone: string | null
		endereco: string | null
		origem: string
		desde: Date
		/** A renda declarada (spec 2026-09-28): tipo e valor em centavos, os dois nulos se não declarou. */
		renda: string | null
		rendaValorCentavos: number | null
		/** O estado civil declarado no cadastro (task 57), nulo se não declarou. */
		estadoCivil: string | null
		/** "É o seu primeiro imóvel?" (task 84), nulo se não respondeu. */
		primeiroImovel: boolean | null
	}
	jornada: { estado: string; documentosEnviados: number; desde: Date }[]
	lead: {
		estado: string
		motivoLiberacao: string | null
		liberadoEm: Date | null
		desde: Date
		/** O que o "Novo lead" do Hub guardou (task 18): `OrigemDoLead` e o texto livre do corretor. */
		origem: string | null
		observacao: string | null
		/** A origem comercial da task 60: a campanha, o anúncio e a URL por onde a pessoa chegou. */
		campanha: string | null
		anuncio: string | null
		link: string | null
		/** A triagem da task 62 (`TriagemDoLead`) e a descrição: o que se apurou do nome da pessoa. */
		triagem: string | null
		triagemDescricao: string | null
		/** O nome e o WhatsApp deixados na página de captura (task 60), que ficam no lead depois do vínculo. */
		nome: string | null
		telefone: string | null
	}[]
	/**
	 * As conversas com a Duda ligadas ao lead do titular (D-33), pela mesma régua da eliminação (`apagarDoTitular`): a do
	 * mesmo WhatsApp que ninguém ligou a ele fica de fora. As mensagens são as que ainda estão guardadas (D-9), na ordem em
	 * que foram gravadas. Nunca o `mid` da Meta nem o eco.
	 */
	conversas: {
		canal: string
		/** O número da conta no Instagram (IGSID), ou o telefone no WhatsApp. */
		contato: string
		estado: string
		desde: Date
		/** "<id> · <título>", como no lead. */
		anuncio: string | null
		nome: string | null
		telefone: string | null
		rendaCentavos: number | null
		carteiraAssinada: boolean | null
		fgts: boolean | null
		restricaoNoNome: boolean | null
		interesse: string | null
		/** "<nome> (@usuario)", o perfil do Instagram que a DW leu da Meta (task 130.5). */
		perfil: string | null
		/** Por que a Duda chamou a equipe, enquanto a pessoa espera (task 130.5). */
		motivoDoChamado: string | null
		mensagens: { autor: string; texto: string; em: Date }[]
	}[]
	interesses: {
		imovel: string
		estado: string
		observacao: string | null
		desde: Date
		encerradoEm: Date | null
	}[]
	visitas: {
		imovel: string
		inicio: Date
		local: string
		desfecho: string | null
		encerradaEm: Date | null
		remarcacoes: { de: Date; para: Date; motivo: string | null }[]
	}[]
	negociacoes: {
		imovel: string
		etapa: string
		corretor: string | null
		correspondente: string | null
		desde: Date
		encerradaEm: Date | null
		motivoEncerramento: string | null
		/** As etapas personalizadas da linha do tempo (task 67): texto livre sobre o titular. */
		anotacoes: { texto: string; autor: string; em: Date }[]
	}[]
	/**
	 * O follow-up mensal (task 71): por que e quando a equipe volta a procurar o titular. O motivo é
	 * `MotivoDoFollowUp`; o encerramento, `EncerramentoDoFollowUp`. Quem é o corretor fica de fora, como
	 * quem registrou a análise.
	 */
	followUps: {
		motivo: string
		estado: string
		proximoContatoEm: string
		contatos: number
		desde: Date
		encerradoEm: Date | null
		encerramento: string | null
		/**
		 * O titular voltou a negociar depois dele (`RETOMADO`): a linha segue `ATIVO` até outro follow-up a
		 * encerrar, mas ele acabou — a cópia não fala em próximo contato (review da #191).
		 */
		retomado: boolean
	}[]
	financiamento: {
		etapa: string
		protocolo: string | null
		desde: Date
		/**
		 * A análise de crédito do processo (task 65): o resultado, a condição (só no condicionado) e
		 * quando. Null antes dela e no processo aberto antes da task. A descrição do correspondente
		 * (task 96) vai junto; o print não, como o PDF da simulação e o formulário: o `.zip` leva os
		 * documentos do cliente.
		 */
		credito: { resultado: string; condicao: string | null; em: Date; descricao?: string | null } | null
		/** Todos os valores que a simulação guarda (review do Codex no #67): em reais, como gravados. */
		simulacoes: {
			valorUnidade: string
			rendaConsiderada: string
			entrada: string
			subsidio: string
			valorFinanciado: string
			parcela: string
			prazoMeses: number
			em: Date
		}[]
		retornos: {
			tipo: string
			descricao: string | null
			recebidoEm: Date
			/** Só na exigência resolvida: quando e quem resolveu. */
			resolvidoEm: Date | null
			resolvidoPor: string | null
		}[]
	}[]
	/**
	 * As consultas de crédito do CPF do titular: quando, o desfecho e quem pediu (nulo na reconsulta
	 * automática). Nunca o `erro` (diagnóstico interno) nem nada do bureau — a tabela nem guarda.
	 */
	consultasDeCredito: { em: Date; resultado: string; quem: string | null }[]
	documentos: {
		tipo: string
		/** O nome do documento personalizado (task 89), que o titular reconhece; nulo nos tipos da lista. */
		nome?: string | null
		situacao: string
		origem: string
		nomeArquivo: string
		enviadoEm: Date | null
		/** Só no documento devolvido: o motivo que o titular recebeu para mandar de novo. */
		motivoDevolucao: string | null
	}[]
	acessosAosDocumentos: {
		documento: string
		quem: string | null
		acao: string
		finalidade: string | null
		/** Obrigatória na finalidade `OUTRO` (CHECK `evento_documento_finalidade_consistente`): sem ela, "Outro" não diz nada. */
		descricao: string | null
		em: Date
	}[]
	/** `ate` nulo: a pré-análise ainda aberta, cujo acesso dura enquanto ela durar (task 106.5). */
	concessoesDeAcesso: { quem: string | null; motivo: string; ate: Date | null }[]
	registroDeAcoes: { acao: string; quem: string | null; papel: string | null; em: Date }[]
	aparelhos: { plataforma: string; registradoEm: Date }[]
	pedidos: { tipo: string; estado: string; recebidoEm: Date; respostas: { texto: string; em: Date }[] }[]
	/** O que vai para o `.zip`: os arquivos que existem no storage (fora de `ENVIANDO` e `ABANDONADO`). */
	arquivos: { chave: string; tipo: string; nomeArquivo: string; contentType: string }[]
}

export abstract class LeiturasDaCopia {
	/**
	 * `null` quando o titular não existe. O titular é um cliente ou o lead da página de captura sem cliente
	 * (task 75); o lead que já ganhou cliente é lido pelo cliente, onde os dados dele estão agora.
	 */
	abstract dadosDoTitular(titular: TitularDoPedido): Promise<DadosDoTitular | null>
}
