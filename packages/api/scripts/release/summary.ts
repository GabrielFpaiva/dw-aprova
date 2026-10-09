import type { PendingReport, ReleaseResult } from './release'

const short = (sha: string) => sha.slice(0, 7)
const cell = (text: string) => text.replace(/\s+/g, ' ').replace(/\|/g, '\\|')

function table(pending: PendingReport[]): string {
	if (!pending.length) return 'Nenhuma migration pendente.'
	return [
		'| Migration | Veredito | Motivo |',
		'| --- | --- | --- |',
		...pending.map(
			p =>
				`| \`${p.tag}\` | ${p.verdict === 'auto' ? 'passa sozinha' : 'espera o ok'} | ${cell(p.reasons.join('; ') || '-')} |`,
		),
	].join('\n')
}

/** Migrations retidas, liberadas à mão, já estão no banco: a garantia de "a API anterior continua funcionando" some. */
function heldWarning(held: string[] | undefined): string | null {
	if (!held?.length) return null
	const tags = held.map(tag => `\`${tag}\``).join(', ')
	return `Ação urgente: as migrations retidas que você liberou já foram aplicadas (${tags}). Elas podem ter apagado ou mudado algo que a versão anterior da API usa, então a API que está no ar pode não funcionar com o banco atual. Confira agora.`
}

/** O SQL no repositório já não é o que rodou em produção para essas migrations: aviso, não erro. */
function editedWarning(edited: string[] | undefined): string | null {
	if (!edited?.length) return null
	const tags = edited.map(tag => `\`${tag}\``).join(', ')
	return `Atenção: estas migrations foram alteradas depois de aplicadas em produção: ${tags}. O que roda no banco pode ser diferente do que está no repositório; confira se a edição foi só de comentário ou formatação.`
}

function joinParts(parts: Array<string | null>): string {
	return parts.filter((part): part is string => part !== null).join('\n')
}

export function exitCode(result: ReleaseResult): 0 | 1 {
	// `stale` é um release pulado de propósito, não uma falha.
	return result.status === 'ok' || result.status === 'dry-run' || result.status === 'stale' ? 0 : 1
}

export function summarize(result: ReleaseResult, commit: string): string {
	switch (result.status) {
		case 'ok':
			return joinParts([
				'## Release concluído',
				'',
				`Commit \`${short(commit)}\` no ar (deploy \`${result.deployId}\`).`,
				result.migrated.length
					? `Migrations aplicadas: ${result.migrated.map(tag => `\`${tag}\``).join(', ')}.`
					: 'Nenhuma migration pendente.',
				editedWarning(result.edited) && '',
				editedWarning(result.edited),
			])
		case 'dry-run':
			return joinParts([
				'## Ensaio (dry-run): nada foi aplicado',
				'',
				table(result.pending),
				editedWarning(result.edited) && '',
				editedWarning(result.edited),
			])
		case 'stale':
			return [
				'## Release pulado: já existe um commit mais novo na main',
				'',
				result.reason,
				'',
				'Nada foi aplicado e a API não foi atualizada. O release do commit mais novo cuida de tudo.',
			].join('\n')
		case 'held':
			return joinParts([
				'## Release parado: há migration que espera o seu ok',
				'',
				table(result.pending),
				'',
				'Para liberar, abra **Actions → Release → Run workflow** e digite em `approve_hold`:',
				'',
				`\`${result.approveWith}\``,
				'',
				'Digite o código inteiro, com o `@` e o hash: ele vem do SQL que você revisou, então se o SQL mudar depois, o código muda e o ok antigo deixa de valer.',
				'Nada foi aplicado e a API não foi atualizada.',
				editedWarning(result.edited) && '',
				editedWarning(result.edited),
			])
		case 'drift':
			return [
				'## Release parado: banco e repositório divergem',
				'',
				result.reason,
				'',
				'Nada foi aplicado e a API não foi atualizada. Confira `drizzle.__drizzle_migrations` em produção contra o `_journal.json`.',
			].join('\n')
		case 'ci-not-green':
			return [
				'## Release recusado: o CI deste commit não está verde',
				'',
				result.reason,
				'',
				'Nada foi aplicado e a API não foi atualizada. Espere o CI terminar verde (ou corrija o que falhou) e rode de novo.',
			].join('\n')
		case 'deploy-failed':
			return [
				'## Deploy falhou',
				'',
				`O Render terminou o deploy como \`${result.deployStatus}\` e manteve a versão anterior no ar.`,
				'',
				heldWarning(result.appliedHeld) ??
					'Nesta execução só foram aplicadas migrations seguras, que só adicionam, então a versão anterior continua funcionando com o banco. Exceção: se um release anterior foi interrompido depois de aplicar uma migration retida que você liberou, ela já está no banco e a versão anterior pode não funcionar. Nesse caso, confira o painel do Render.',
			].join('\n')
		case 'rolled-back':
			return joinParts([
				'## Release falhou e a API voltou à versão anterior',
				'',
				result.reason,
				heldWarning(result.appliedHeld) && '',
				heldWarning(result.appliedHeld),
			])
		case 'rollback-failed':
			return joinParts([
				'## Atenção: o release falhou e a volta automática também',
				'',
				result.reason,
				'',
				'Confira o serviço no painel do Render agora.',
				heldWarning(result.appliedHeld) && '',
				heldWarning(result.appliedHeld),
			])
	}
}

/** Para o caminho em que o release estoura antes de produzir um resultado: o resumo do GitHub nunca fica vazio. */
export function summarizeError(message: string): string {
	return [
		'## Release falhou antes de terminar',
		'',
		message,
		'',
		'Confira o log do job. Se a mensagem fala em migration, olhe `drizzle.__drizzle_migrations` e o painel do Render antes de rodar de novo.',
	].join('\n')
}
