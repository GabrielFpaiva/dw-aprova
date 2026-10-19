import type { MouseEvent } from 'react'

/**
 * O clique que a SPA leva: botão principal, sem tecla de nova aba. Com Ctrl, ⌘, Shift ou o botão do meio, o link
 * segue o `href` e abre noutra aba, como qualquer link.
 */
export const cliqueSimples = (e: MouseEvent) =>
	e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.defaultPrevented
