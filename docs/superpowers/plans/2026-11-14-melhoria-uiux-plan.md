# Melhoria de UI/UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Priorizar informações operacionais e reduzir a densidade das telas do app.

**Architecture:** As telas continuam no `Index.html`; serão acrescentados estados transitórios de UI para seções e filtros. Não há alteração do modelo salvo no servidor.

**Tech Stack:** Google Apps Script, HTML/CSS/JavaScript puro, Node assertions.

**Spec:** `docs/superpowers/specs/2026-11-14-melhoria-uiux-design.md`

## Global Constraints

- Usuários comuns veem apenas cinco abas; Admin é exclusivo do administrador.
- Preservar todos os lançamentos e cálculos existentes.
- Publicar a implantação depois da implementação validada.

## Review Focus

- Banco sem saldo não pode expor ação de débito ativa em Saldos.
- Filtros administrativos não podem ocultar dados permanentemente.
- Seções de Ajustes precisam continuar acessíveis e operáveis no celular.
- Cabeçalho deve manter texto compreensível em largura estreita.
- Atalho de banco deve abrir o formulário Banco, não criar lançamento automaticamente.

### Task 1: Priorizar saldos e banco

**Files:** `Index.html`, `testes/testes.js`

- [ ] Criar teste que exige resumo financeiro e atalho de banco.
- [ ] Verificar falha.
- [ ] Implementar os três indicadores, histórico resumido e atalho para Lançar > Banco.
- [ ] Verificar testes.

### Task 2: Organizar Ajustes e estado do cabeçalho

**Files:** `Index.html`, `testes/testes.js`

- [ ] Criar teste para grupos recolhíveis e estado consolidado.
- [ ] Verificar falha.
- [ ] Implementar grupos recolhíveis e texto de status único responsivo.
- [ ] Verificar testes.

### Task 3: Filtrar e resumir usuários no Admin

**Files:** `Index.html`, `testes/testes.js`

- [ ] Criar teste para campo de busca, filtro e contadores.
- [ ] Verificar falha.
- [ ] Implementar filtros somente no cliente e estatísticas administrativas.
- [ ] Verificar testes.

### Task 4: Verificação e publicação

**Files:** `Index.html`, `Código.js`, `testes/testes.js`

- [ ] Executar `node testes/testes.js`, `node --check Código.js` e `git diff --check`.
- [ ] Conferir fluxos nas seis telas da prévia local.
- [ ] Publicar uma nova versão no mesmo deployment do Apps Script.
