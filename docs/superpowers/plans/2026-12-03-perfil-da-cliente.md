# Perfil da cliente Implementation Plan

> **For agentic workers:** execução nativa (superpowers:executing-plans), sem commit até o OK do Guilherme.

**Goal:** foto, nome e senha no perfil da cliente; a clínica vê a foto.

**Architecture:** tabela `user_photos` (uma linha por conta) com RLS; `app_client` escreve a própria, `app_panel` lê as de fichas ligadas e confirmadas da clínica. Telas carregam só o `id`.

**Tech Stack:** Next 16, Drizzle, PostgreSQL 17, Better Auth, sharp.

**Spec:** `docs/superpowers/specs/2026-12-03-perfil-da-cliente-design.md`

## Global Constraints

- Foto: 256 px, WebP qualidade 80, no máximo 102400 bytes; 10 trocas a cada 10 minutos por conta.
- Nenhuma rota pública de foto; `Cache-Control: private, max-age=3600`.
- A ficha (`patients`) nunca é alterada pelo perfil.

## Review Focus

- Arquivo que não é imagem: erro em português, foto antiga mantida.
- Foto de outra clínica, ficha pendente ou anonimizada: 404.
- Sessão encerrada ao abrir a foto: 404.
- Nome vazio ou com mais de 100 caracteres: erro, nada muda.
- Senha atual errada: erro, senha mantida.

### Task 1: banco

**Files:** `src/db/schema/auth.ts`, `drizzle/0049_user_photos.sql`, `tests/integration/client-access.test.ts`
**Produces:** `userPhotos { userId, id, data, byteSize, updatedAt }`

### Task 2: módulo

**Files:** `src/modules/clients/profile.ts`, `tests/integration/client-profile.test.ts`
**Produces:** `getProfile(ctx)`, `saveUserPhoto(ctx, input)`, `removeUserPhoto(ctx)`, `getOwnPhoto(ctx)`, `getClientPhoto(clinicId, id)`, `renameClient(userId, name)`

### Task 3: perfil da cliente

**Files:** `src/app/[slug]/perfil/*`, `src/modules/clients/forms.ts`, `src/lib/auth.ts`, `e2e/client-area.spec.ts`

### Task 4: painel e privacidade

**Files:** `src/components/avatar.tsx`, `src/app/admin/(painel)/foto-cliente/[id]/route.ts`, `pacientes/[id]/page.tsx`, `patient-search.tsx`, `agenda/[id]/page.tsx`, `patients.ts`, `appointments.ts`, `privacidade/page.tsx`
