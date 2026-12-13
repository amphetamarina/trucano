// Opens the built app with Playwright and saves screenshots of the main flows.
// Uses a fresh data directory and the fake engines, so nothing touches your
// real database or spends your subscription. Pass --real to use the real CLIs.
// The tour reads the Portuguese screens, so it pins the language; the agent's computer needs Docker,
// and without it that section is skipped instead of waiting for a container that will never come up.
import { _electron as electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = process.argv.find((a, i) => i >= 2 && !a.startsWith('--')) ?? 'screens'
const real = process.argv.includes('--real')
mkdirSync(out, { recursive: true })

const data = mkdtempSync(join(tmpdir(), 'tucano-'))
for (const dir of [tmpdir(), '/tmp']) rmSync(join(dir, 'tucano-demo-tasks.json'), { force: true }) // the demo connector starts from its sample list
// The agent's computer runs in Docker. A machine without it (the NixOS dev shell, for one) still runs
// the rest of the tour.
const hasDocker = (() => {
  try {
    execFileSync('docker', ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

const app = await electron.launch({
  args: ['.'],
  env: {
    ...process.env,
    TUCANO_DATA: data,
    TUCANO_SEED: '1',
    // The screens this story reads and clicks are the Portuguese ones, so the language is pinned
    // instead of following the machine's.
    TUCANO_LOCALE: process.env.TUCANO_LOCALE ?? 'pt-BR',
    // The one-time "help us improve Tucano?" ask opens over the app a few seconds after it is up and
    // would swallow the next click. Nothing is sent and nobody is asked in a demo run.
    DO_NOT_TRACK: '1',
    ...(real ? {} : { TUCANO_FAKE_ENGINES: '1' })
  }
})
const win = await app.firstWindow()
await win.setViewportSize({ width: 1280, height: 820 })
await win.waitForSelector('.sidebar')
const errors = []
win.on('pageerror', (e) => errors.push(String(e)))
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

const shots = []
// Set when the agent's computer section runs but the service card does not show up; that step
// reports itself where it happens, so the frame count below does not blame the number.
let servicePanelMissing = false
const shot = async (name) => {
  shots.push(name)
  await win.screenshot({ path: `${out}/${name}.png` })
}
const busy = '.msg .shimmer, .msg .typing, .system-line.is-pending'
// Waits until nothing is routing or answering, including replies that start later (handoffs).
async function settle() {
  const deadline = Date.now() + (real ? 180_000 : 15_000)
  let quiet = 0
  while (Date.now() < deadline && quiet < (real ? 6 : 3)) {
    await win.waitForTimeout(500)
    quiet = (await win.locator(busy).count()) === 0 ? quiet + 1 : 0
  }
}
async function send(text) {
  await win.fill('.composer textarea', text)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(400)
}
// An agent's row opens its DM; its page is behind the gear, which only shows while the row is hovered.
async function agentPage(name) {
  await win.hover(`.agent-row:has-text("${name}")`)
  await win.click(`.agent-row:has-text("${name}") .agent-row__gear`)
}

await shot('01-inicio')

// No mention, two agents: the router picks.
await send('O build do checkout quebrou depois do último merge. Alguém consegue olhar o que pode ser?')
await win.waitForSelector('.system-line')
await shot('02-router-escolhendo')
await settle()
await shot('03-router-escolheu')

// The agent asks a question with ask_user; the next message answers it.
await send('@lia antes de sugerir qualquer coisa, use a ferramenta de pergunta pra me perguntar qual é o meu prazo.')
await settle()
await shot('04-pergunta')
await send('Até sexta.') // the message box still answers, as before
await settle()
await shot('05-respondeu-pergunta')

// Several decisions: a card under the reply, one at a time, then a review before sending.
await send('@lia me ajuda a decidir')
await settle()
await win.waitForSelector('.ask--answer')
await shot('05a-decisoes')
await win.locator('.ask-option').first().click()
await win.fill('.ask__text', 'Até sexta.')
await win.keyboard.press('Enter')
await shot('05b-decisoes-revisao')
await win.locator('.ask .btn--primary').click()
await settle()

// Handoff: Lia mentions Theo, who answers next.
await send('@lia peça pro Theo calcular a mediana de 3, 9 e 4, mencionando ele com arroba. Você não calcula.')
await settle()
await shot('06-handoff')

// Uso e limites is a tab of the Operação hub now: the sidebar row opens the hub, the tab opens the page.
await win.click('.nav-item[data-hub="operations"]')
await win.click('.hub__tab[data-tab="usage"]')
await shot('07-uso')

// ---------- M3: connector, grant, tools, approval ----------

await win.click('.sidebar__tool--connectors')
await win.click('button:has-text("Adicionar personalizado")')
await win.click('button[role=radio]:has-text("Local")')
await win.click('text=Preencher com o servidor de demonstração')
await shot('08-novo-conector')
await win.click('.connector__actions button.btn--primary')
await win.waitForSelector('.connector-modal .tag:text-is("conectado")', { timeout: 20_000 }) // the new connector opens in a window
await shot('09-conector-ferramentas')
await win.keyboard.press('Escape') // the connector's page is a modal now: close it before walking the sidebar

// Give Lia read and write on it.
await agentPage('Lia')
await win.click('.tabs [role=tab]:has-text("Ferramentas")')
await win.click('[role="radiogroup"][aria-label^="Tarefas"] button:has-text("Ler e escrever")')
await win.waitForSelector('.save-state.is-saved')
await shot('10-grant')

await win.click('.phead__back') // back to the agent's chat, the way the page offers it
await send('Liste as minhas tarefas.')
await settle()
await shot('11-consultou')

await send('Apague a tarefa 2, por favor.')
await settle()
await win.waitForSelector('.approval', { timeout: real ? 60_000 : 5000 })
await shot('12-pedido-de-aprovacao')

await win.click('.approval button:has-text("Aprovar")')
await settle()
await shot('13-aprovado')

await win.click('.nav-item:has-text("Aprovações")')
await shot('14-aprovacoes')

await win.click('.sidebar__tool--connectors')
await win.click('.catalog__card.is-mine')
await shot('15-ferramenta-nova')
await win.keyboard.press('Escape') // the card opens as a modal, over the sidebar

// Theo (Codex) reads the same connector.
await agentPage('Theo')
await win.click('.tabs [role=tab]:has-text("Ferramentas")')
await win.click('[role="radiogroup"][aria-label^="Tarefas"] button:text-is("Ler")')
await win.waitForSelector('.save-state.is-saved')
await win.click('.phead__back') // back to the agent's chat, the way the page offers it
await send('Quais tarefas ainda estão abertas?')
await settle()
await shot('16-codex-consultou')

// ---------- M4: memory ----------

await win.click('.agent-row:has-text("Lia") .nav-item') // the agent row opens her DM
await send('lembra que eu prefiro PR pequeno, com descrição em bullets')
await settle()
await win.waitForSelector('.memory-chip', { timeout: real ? 60_000 : 5000 })
await shot('17-guardou-memoria')

// Fill the DM past the window, with a preference only I state, then summarize.
if (!real) {
  await send('eu prefiro café sem açúcar nas reuniões')
  await settle()
  for (let i = 1; i <= 14; i++) {
    await send(`mensagem de enchimento ${i}`)
    await settle()
  }
  await win.click('.topbar button:has-text("Resumo")')
  await win.click('.summary button:has-text("Resumir agora")')
  await win.waitForSelector('.summary textarea', { timeout: 10_000 })
  await shot('18-resumo')
}

await win.click('.nav-item[data-hub="knowledge"]')
await win.click('.hub__tab[data-tab="memory"]')
await shot('19-memoria')

// ---------- M5: the agent's computer ----------

if (hasDocker) {
  await agentPage('Lia')
  await win.click('.tabs [role=tab]:has-text("Ferramentas")')
  await win.click('[aria-label="Computador"] button:text-is("Linux isolado")')
  await win.waitForSelector('.computer .tag:text-is("ligado")', { timeout: 300_000 })
  await shot('20-computador')
  await win.click('.phead__back') // back to the agent's chat, the way the page offers it
  if (real) {
    await send('Cria um dashboard simples de vendas por mês (dados inventados, 6 meses) numa página HTML com gráfico, sobe ele num serviço e me mostra um print.')
    await settle()
  } else {
    await send("rode `mkdir -p site && printf '<meta charset=utf-8><h1 style=\"font:48px sans-serif;color:#2f6bf2\">Vendas por mês</h1><p>Jan 10 · Fev 14 · Mar 9</p>' > site/index.html && ls site`")
    await settle()
    await send('suba `cd site && python3 -m http.server 8000 --bind 0.0.0.0` na porta 8000')
    await settle()
    await send('print de http://localhost:8000')
    await settle()
    await send('mostre `site/index.html`')
    await settle()
  }
  await shot('21-computador-chat')
  await win.click('.artifact-image')
  await win.waitForTimeout(500)
  await shot('22-painel-print')
  await win.keyboard.press('Escape') // close the screenshot lightbox
  const open = win.locator('.artifact-card--service button:has-text("Abrir")')
  if (await open.count()) {
    await open.first().click()
    await win.waitForTimeout(1500)
    await shot('23-painel-servico')
  } else {
    // The card only shows up when the service came up, so its absence is a step that did not
    // happen: say which one, instead of letting the frame count below report it as a number.
    servicePanelMissing = true
    errors.push('tour: the service card never appeared, so 23-painel-servico was not written')
  }
} else {
  console.log('tour: no docker here, so the computer section (frames 20 to 23) is skipped')
}

// ---------- M6: routines ----------

// Rotinas is a tab of the Operação hub, like Uso e limites above.
await win.click('.nav-item[data-hub="operations"]')
await win.click('.hub__tab[data-tab="routines"]')
await shot('24-rotinas-vazio')
await win.click('.cal__empty button:has-text("Fechamento da semana")')
// The example fills the name and the schedule; the agent and where it posts are picked here, in the
// form's own selects (a button and a menu, no native <select>).
await win.locator('.routine-form [role=combobox]').nth(0).click()
await win.click('[role="option"]:has-text("Lia")')
await win.locator('.routine-form [role=combobox]').nth(1).click()
await win.click('[role="option"]:has-text("#engenharia")')
await shot('25-rotina-nova')
await win.click('button:has-text("Criar rotina")')
await win.locator('.routine-form').waitFor({ state: 'detached' })
// The routine is a block on the calendar. The calendar shows only what's still to come, so past
// Friday 17:00 this week's block is gone: find it next week, and come back to this one for the run.
const routine = win.locator('.cal__ev:has-text("Fechamento da semana")')
const later = (await routine.count()) === 0
if (later) await win.keyboard.press('ArrowRight')
await routine.first().click()
await win.click('.cal-pop button:has-text("Rodar agora")')
if (later) await win.keyboard.press('t')
const ran = win.locator('.cal__ev:has-text("Fechamento da semana"):has(.cal__mark.is-ok)')
await ran.waitFor({ timeout: 120_000 })
await win.keyboard.press('Escape') // the popover can cover the run's block
await ran.first().click()
await shot('26-rotinas')
await win.click('.cal-pop button:has-text("Ver a")')
await settle()
await shot('27-rotina-na-conversa')

// The frames are proof, so a run that silently skipped a step cannot pass. How many a correct run
// writes depends on the flags: 29 with Docker for the agent's computer section and 25 without it,
// minus the summary frame (18-resumo) when --real is on, because summarizing needs a fake engine.
// A missing service card is already reported where it happens, so it is not counted twice here.
const expected = 25 + (hasDocker ? 4 : 0) - (real ? 1 : 0)
if (shots.length !== expected && !servicePanelMissing) {
  errors.push(`tour: wrote ${shots.length} frames, expected ${expected}`)
}

console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'no console errors')
console.log(`data: ${data}`)
await app.close()
// A window that logged an error, or a step that did not happen, is a failed run and not a warning.
if (errors.length) process.exitCode = 1
// Computers made by this run go with it.
if (hasDocker) {
  const prefix = `tucano-${createHash('sha1').update(data).digest('hex').slice(0, 6)}-`
  const ids = execFileSync('docker', ['ps', '-aq', '--filter', `name=${prefix}`], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  if (ids.length) execFileSync('docker', ['rm', '-f', ...ids], { stdio: 'ignore' })
}
