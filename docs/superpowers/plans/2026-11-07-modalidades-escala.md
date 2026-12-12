# Modalidades de Escala Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir configurar ciclos 2×2, 24×72 e expediente, além da escala 12×24/12×48 já existente.

**Architecture:** O estado recebe uma modalidade opcional, persistida junto da configuração atual. As modalidades de plantão são representadas pelos ciclos já existentes; `expediente` é calculado no motor como jornada fixa em dias úteis que não são feriados. O assistente inicial cria o estado adequado sem modificar as escalas já gravadas.

**Tech Stack:** Google Apps Script V8, HTML/CSS/JavaScript sem framework e testes Node.js com `assert`.

**Spec:** `docs/superpowers/specs/2026-11-07-modalidades-escala-design.md` (decisões aprovadas nesta conversa).

## Global Constraints

- Manter idêntico o bloco `//#UTIL-START` a `//#ENGINE-END` em `Código.js` e `Index.html`.
- Não executar `clasp push`.
- Escalas existentes preservam o comportamento atual.
- Expediente é fixo de 08:00 a 16:30, de segunda a sexta, exceto feriados cadastrados.

## Review Focus

- Datas de sábado, domingo e feriado não podem gerar turno de expediente.
- Uma dispensa ou férias deve cancelar o expediente gerado para um dia útil.
- As modalidades de plantão devem manter a duração correta quando começam próximo da meia-noite.
- Uma DRSO em dia sem expediente deve continuar podendo ser incluída.
- O título do evento de Agenda do expediente deve ser distinguível de um plantão.

---

### Task 1: Representar modalidades no motor e no armazenamento

**Files:**
- Modify: `Código.js:55-132,366`
- Modify: `Index.html:314-391`
- Test: `testes/testes.js`

**Interfaces:**
- Produces: `S.modalidade`, com valores `12x24-12x48`, `2x2-8`, `2x2-10`, `24x72`, `expediente` ou vazio para dados anteriores.
- Produces: `baseDoDia(data)` retornando `dia` para um dia útil de expediente e `folga` nos demais dias.

- [ ] **Step 1: Write the failing tests**

```js
assert.strictEqual(E.turnoEscala('expediente', '2026-06-01'), 'dia');
assert.strictEqual(E.turnoEscala('expediente', '2026-06-06'), 'folga');
assert.strictEqual(E.turnoEscala('expediente', '2026-04-03'), 'folga');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node testes/testes.js`
Expected: FAIL because the modality-aware calculation does not exist.

- [ ] **Step 3: Implement the modality-aware state**

Add `modalidade` to normalization and persisted config. Represent 2×2 and 24×72 by their cycles; special-case only `expediente` in the shared engine using `S.feriados`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node testes/testes.js`
Expected: PASS.

### Task 2: Criar as opções no assistente inicial

**Files:**
- Modify: `Index.html:609-619,1204-1213`
- Test: `testes/testes.js`

**Interfaces:**
- Consumes: modalidade e horários do motor.
- Produces: estado inicial com ciclo, horários e modalidade correspondentes à escolha do usuário.

- [ ] **Step 1: Write the failing tests**

Add assertions for os ciclos e horários criados: 2×2 de 8h, 2×2 de 10h, 24×72 e Expediente 08:00–16:30.

- [ ] **Step 2: Run test to verify it fails**

Run: `node testes/testes.js`
Expected: FAIL because the wizard supports only 12×24/12×48.

- [ ] **Step 3: Implement the wizard templates**

Render a modality selector, a date and a start-time input for plantão modes. Hide the start-time input for Expediente; seed each cycle and calculate its end time from the fixed duration.

- [ ] **Step 4: Run test to verify it passes**

Run: `node testes/testes.js`
Expected: PASS.

### Task 3: Diferenciar o expediente na Agenda e validar a integração

**Files:**
- Modify: `Código.js:472-501`
- Modify: `Index.html:565-621,857-865`
- Test: `testes/testes.js`

**Interfaces:**
- Consumes: turnos de origem `escala` com `S.modalidade === 'expediente'`.
- Produces: eventos de Agenda com título `Expediente` e interface que mostra o tipo de serviço corretamente.

- [ ] **Step 1: Write the failing tests**

Test that `srvEspec_` produces `Expediente` for a weekday and that the fake calendar gets no event on a weekend or registered holiday.

- [ ] **Step 2: Run test to verify it fails**

Run: `node testes/testes.js`
Expected: FAIL because Agenda uses the current plantão title and does not cover the new mode.

- [ ] **Step 3: Implement the minimal Agenda and UI labeling changes**

Use the modality only when the generated service is from the schedule; leave DRSO and permuta labels unchanged.

- [ ] **Step 4: Run test to verify it passes**

Run: `node testes/testes.js`
Expected: PASS.

- [ ] **Step 5: Run complete verification**

Run: `node testes/testes.js; node --check Código.js; git diff --check`
Expected: `ok`, no syntax errors and no whitespace errors.
