// Fictitious account created by e2e/global-setup.ts in the e2e test database.
export const TEST_ADMIN = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "admin@example.test",
  name: "Administradora de Teste",
  password: "senha-de-teste-e2e-bem-longa",
};

// Second account, used by the patient suite so it does not depend on the order
// of the other specs. It sets up its own 2FA (see e2e/helpers.ts).
export const TEST_ADMIN_PATIENTS = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "pacientes@example.test",
  name: "Administradora de Pacientes",
  password: "senha-de-teste-pacientes-bem-longa",
};

// Third account, used by the services suite.
export const TEST_ADMIN_SERVICES = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "servicos@example.test",
  name: "Administradora de Serviços",
  password: "senha-de-teste-servicos-bem-longa",
};

// Fourth account, used by the schedule suite (business hours and blocks).
export const TEST_ADMIN_SCHEDULE = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "expediente@example.test",
  name: "Administradora de Expediente",
  password: "senha-de-teste-expediente-bem-longa",
};

// Fifth account, used by the agenda suite.
export const TEST_ADMIN_AGENDA = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "agenda@example.test",
  name: "Administradora de Agenda",
  password: "senha-de-teste-agenda-bem-longa",
};

// Sixth account, used by the financial suite.
export const TEST_ADMIN_FINANCE = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "financeiro@example.test",
  name: "Administradora do Financeiro",
  password: "senha-de-teste-financeiro-bem-longa",
};

// Root account: sees every clinic and picks one in /admin/clinicas.
export const TEST_ROOT = {
  role: "root" as const,
  email: "root@example.test",
  name: "Root de Teste",
  password: "senha-de-teste-root-bem-longa",
};

// Root account of the branding suite (each root account sets up its own 2FA).
export const TEST_ROOT_BRANDING = {
  role: "root" as const,
  email: "identidade@example.test",
  name: "Root de Identidade",
  password: "senha-de-teste-identidade-bem-longa",
};

// Owner of the client-area suite's clinic (see CLIENT_AREA in
// e2e/client-area-fixtures.ts): checks the online booking in the agenda.
export const TEST_ADMIN_CLIENT_AREA = {
  role: "admin" as const,
  clinicSlug: "clinica-cliente-a",
  email: "dona-area-cliente@example.test",
  name: "Dona da Área da Cliente",
  password: "senha-de-teste-area-cliente-bem-longa",
};

// Owner of clinic B of the client-area fixtures: answers the provisional
// records of e2e/patient-links.spec.ts.
export const TEST_ADMIN_PATIENT_LINKS = {
  role: "admin" as const,
  clinicSlug: "clinica-cliente-b",
  email: "dona-fichas-online@example.test",
  name: "Dona das Fichas Online",
  password: "senha-de-teste-fichas-online-bem-longa",
};

// Owner used by the clinic page suite ("Minha página").
export const TEST_ADMIN_CLINIC_PAGE = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "pagina@example.test",
  name: "Administradora da Página",
  password: "senha-de-teste-pagina-bem-longa",
};

// Owner used by the phone panel shell suite (bottom bar and "Mais" sheet).
export const TEST_ADMIN_PANEL_MOBILE = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "painel-celular@example.test",
  name: "Administradora do Painel Celular",
  password: "senha-de-teste-painel-celular-bem-longa",
};

// Owner of the clinic dedicated to the panel home suite (e2e/panel-home.spec.ts),
// so today's numbers are not disturbed by the other suites' appointments.
export const PANEL_HOME_CLINIC_SLUG = "clinica-painel-inicio";
export const TEST_ADMIN_PANEL_HOME = {
  role: "admin" as const,
  clinicSlug: PANEL_HOME_CLINIC_SLUG,
  email: "painel-inicio@example.test",
  name: "Karol Teste do Início",
  password: "senha-de-teste-painel-inicio-bem-longa",
};

// Owner used by the phone agenda suite. It shares the panel home clinic (it
// has its own account so each suite sets up its own 2FA) and only touches
// dates far in the future.
export const TEST_ADMIN_AGENDA_PHONE = {
  role: "admin" as const,
  clinicSlug: PANEL_HOME_CLINIC_SLUG,
  email: "agenda-celular@example.test",
  name: "Dona da Agenda no Celular",
  password: "senha-de-teste-agenda-celular-bem-longa",
};

// Owner used by the anamnesis suite (e2e/anamnesis.spec.ts).
export const TEST_ADMIN_ANAMNESIS = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "anamnese@example.test",
  name: "Administradora da Anamnese",
  password: "senha-de-teste-anamnese-bem-longa",
};

// Root account of the anamnesis suite: opens a clinic without anamnesis.
export const TEST_ROOT_ANAMNESIS = {
  role: "root" as const,
  email: "root-anamnese@example.test",
  name: "Root da Anamnese",
  password: "senha-de-teste-root-anamnese-bem-longa",
};

// Owner of the clinic dedicated to the page builder suite
// (e2e/page-builder.spec.ts): a barbershop that publishes its page through
// the panel wizard.
export const PAGE_BUILDER_CLINIC_SLUG = "barbearia-montar-pagina";
export const TEST_ADMIN_PAGE_BUILDER = {
  role: "admin" as const,
  clinicSlug: PAGE_BUILDER_CLINIC_SLUG,
  email: "montar-pagina@example.test",
  name: "Dono da Barbearia",
  password: "senha-de-teste-montar-pagina-bem-longa",
};

// Owner used by the products suite (e2e/products.spec.ts).
export const TEST_ADMIN_PRODUCTS = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "produtos@example.test",
  name: "Administradora de Produtos",
  password: "senha-de-teste-produtos-bem-longa",
};

// Owner used by the stock suite (e2e/stock.spec.ts).
export const TEST_ADMIN_STOCK = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "estoque@example.test",
  name: "Administradora de Estoque",
  password: "senha-de-teste-estoque-bem-longa",
};

// Owner used by the team suite (e2e/team.spec.ts).
export const TEST_ADMIN_TEAM = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "equipe@example.test",
  name: "Administradora da Equipe",
  password: "senha-de-teste-equipe-bem-longa",
};

// Root account of the sign-in suite (e2e/admin-auth.spec.ts): only root has
// 2FA, so this is the account whose 2FA setup and code sign-in it checks.
export const TEST_ROOT_AUTH = {
  role: "root" as const,
  email: "root-acesso@example.test",
  name: "Root de Acesso",
  password: "senha-de-teste-root-acesso-bem-longa",
};

// Owner whose password root changes in e2e/admin-auth.spec.ts ("Mudar senha").
// Its own account, so no other suite loses its sign-in.
export const TEST_ADMIN_PASSWORD_RESET = {
  role: "admin" as const,
  clinicSlug: "grais",
  email: "senha-trocada@example.test",
  name: "Dona da Senha Trocada",
  password: "senha-de-teste-senha-trocada-bem-longa",
};

// Owner used by the returns suite (e2e/returns.spec.ts), in a clinic of its
// own with the clinical module on.
export const RETURNS_CLINIC_SLUG = "clinica-retornos";
export const TEST_ADMIN_RETURNS = {
  role: "admin" as const,
  clinicSlug: RETURNS_CLINIC_SLUG,
  email: "retornos@example.test",
  name: "Dona dos Retornos",
  password: "senha-de-teste-retornos-bem-longa",
};

// Owner used by the anamnesis by link suite (e2e/ficha.spec.ts), in a clinic
// of its own with the clinical module on.
export const FICHA_CLINIC_SLUG = "clinica-ficha";
export const TEST_ADMIN_FICHA = {
  role: "admin" as const,
  clinicSlug: FICHA_CLINIC_SLUG,
  email: "ficha@example.test",
  name: "Dona da Ficha",
  password: "senha-de-teste-ficha-bem-longa",
};

// Owner used by the plan limits suite (e2e/plan-limits.spec.ts), in a clinic
// of its own on the Vírgula plan.
export const PLAN_LIMITS_CLINIC_SLUG = "clinica-planos";
export const TEST_ADMIN_PLAN_LIMITS = {
  role: "admin" as const,
  clinicSlug: PLAN_LIMITS_CLINIC_SLUG,
  email: "planos@example.test",
  name: "Dona dos Planos",
  password: "senha-de-teste-planos-bem-longa",
};

// Owner used by the calendar import suite (e2e/agenda-import.spec.ts), in a
// clinic of its own that starts with no appointments.
export const AGENDA_IMPORT_CLINIC_SLUG = "clinica-importar";
export const TEST_ADMIN_AGENDA_IMPORT = {
  role: "admin" as const,
  clinicSlug: AGENDA_IMPORT_CLINIC_SLUG,
  email: "importar@example.test",
  name: "Dona da Importação",
  password: "senha-de-teste-importar-bem-longa",
};
