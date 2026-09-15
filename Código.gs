// ═══════════════════════════════════════════════════════════════
//  FINANÇAS DO CASAL — Google Apps Script
//  Afonso & Mariana  |  v3.1 — ERP Relacional (Google Sheets)
//  Este arquivo cuida de: doGet, API endpoints, email triggers
// ═══════════════════════════════════════════════════════════════

const SHEET = {
  LANC: 'LANCAMENTOS',
  CFG: 'CONFIG',
  ORC: 'ORCAMENTO',
  CENTROS: 'CENTROS_CUSTO',
  COTACOES: 'COTACOES',
  EMPREST: 'EMPRESTIMOS',
  TAREFAS: 'TAREFAS',
  RECORR: 'RECORRENTES',
  PROVISOES: 'PROVISOES',
  METAS: 'METAS',
  FASES: 'FASES_REFORMA',
  LUADEMEL: 'LUA_DE_MEL',
  CONVIDADOS: 'CONVIDADOS',
  ACERTOS: 'ACERTOS',
};

const LANC_COL = {
  DATA: 0, DESC: 1, CAT: 2, TIPO: 3, RESP: 4, FORMA: 5, VALOR: 6,
  CONTA: 7, OBS: 8, MES: 9, ANO: 10, VLR_AF: 11, VLR_MR: 12,
  CENTRO: 13, PCT_AF: 14, FORN: 15, FID: 16, DT_PAG: 17, STATUS_PAG: 18,
};

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
const MONTH_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

// ── Entrada do Web App ───────────────────────────────────────────
// Não há mais checagem de identidade Google aqui: o deploy roda com
// executeAs=USER_DEPLOYING (sempre o dono) e access=ANYONE, então
// Session.getActiveUser() não é confiável para identificar quem está
// acessando (falha silenciosamente em navegadores/iframes que bloqueiam
// cookies de terceiro — ex.: embutido no Google Sites no Safari mobile).
// A autenticação real (e-mail + senha) acontece no front (tela de login
// em Scripts.html) e é validada a cada chamada de servidor via
// requireAuthorized_(token) — ver login()/validateToken_ abaixo.
function doGet(e) {
  if (e && e.parameter && e.parameter.page === 'manifest') return renderManifest_();

  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('💰 Finanças ERP — Afonso & Mariana')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Serve o Web App Manifest (PWA) como JSON real, servido pelo próprio doGet — evita
 * o hack anterior de embutir o manifest inteiro em base64 numa data URI no HTML.
 * @returns {GoogleAppsScript.Content.TextOutput} Manifest em JSON.
 */
function renderManifest_() {
  const manifest = {
    name: 'ERP Casal',
    short_name: 'ERP',
    description: 'Sistema Financeiro e Gestão de Tarefas Afonso & Mariana',
    start_url: '?pwa=1',
    display: 'standalone',
    background_color: '#F5F5F7',
    theme_color: '#0071E3',
    orientation: 'portrait-primary',
    icons: [
      {
        src: 'https://ui-avatars.com/api/?name=A+M&background=0071E3&color=fff&size=192',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: 'https://ui-avatars.com/api/?name=A+M&background=0071E3&color=fff&size=512',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
  return ContentService.createTextOutput(JSON.stringify(manifest)).setMimeType(ContentService.MimeType.JSON);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Obtém a instância da planilha ativa ou através do ID salvo nas propriedades.
 * Foca exclusivamente na integração nativa com o SpreadsheetApp.
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet} Instância da Planilha do Google.
 * @throws {Error} Se o ID da planilha não estiver configurado.
 */
function getSpreadsheet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss) return ss;
  } catch (e) {
    // Ignora erro se não houver planilha ativa (ex: trigger isolado)
  }

  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) {
    throw new Error(
      'Planilha não encontrada. Execute setSpreadsheetId("SEU_ID") nas propriedades do script.'
    );
  }
  return SpreadsheetApp.openById(id);
}

// ── Autenticação por e-mail + senha ──────────────────────────────
// Substitui a checagem por conta Google (não confiável neste deploy — ver
// comentário em doGet). Credenciais (hash+salt, nunca a senha em texto)
// ficam em Script Properties, fora da planilha. Sessão = token assinado
// (HMAC-SHA256) com e-mail + data de emissão; sem estado no servidor, então
// validar não custa leitura de planilha. O client (runGas em Scripts.html)
// anexa esse token como o ÚLTIMO argumento de toda chamada — por isso
// requireAuthorized_() é sempre invocado como requireAuthorized_(arguments[arguments.length - 1]).
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

function toHex_(signedBytes) {
  return signedBytes.map((b) => ((b < 0 ? b + 256 : b).toString(16).padStart(2, '0'))).join('');
}

function hashPassword_(password, salt) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + String(password || ''),
    Utilities.Charset.UTF_8
  );
  return toHex_(digest);
}

function getUserCredentials_() {
  const raw = PropertiesService.getScriptProperties().getProperty('USER_CREDENTIALS') || '{}';
  try {
    return JSON.parse(raw);
  } catch (e) {
    return {};
  }
}

function getSessionSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SESSION_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SESSION_SECRET', secret);
  }
  return secret;
}

function signPayload_(payload) {
  return toHex_(Utilities.computeHmacSha256Signature(payload, getSessionSecret_()));
}

/**
 * Valida e-mail + senha e devolve um token de sessão assinado.
 * Ponto de entrada da autenticação — não passa por requireAuthorized_.
 * @returns {{ok: boolean, email: string, token: string, expiresAt: number}}
 * @throws {Error} Se e-mail/senha não conferem.
 */
function login(email, password) {
  const normalized = String(email || '').trim().toLowerCase();
  const creds = getUserCredentials_()[normalized];
  if (!creds || hashPassword_(password, creds.salt) !== creds.hash) {
    throw new Error('E-mail ou senha inválidos.');
  }
  const issuedAt = Date.now();
  const payload = normalized + '|' + issuedAt;
  const token = Utilities.base64EncodeWebSafe(payload) + '.' + signPayload_(payload);
  return { ok: true, email: normalized, token, expiresAt: issuedAt + SESSION_MAX_AGE_MS };
}

/**
 * Valida um token de sessão emitido por login().
 * @returns {string|null} E-mail do dono do token, ou null se inválido/expirado.
 */
function validateToken_(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') === -1) return null;
  const [payloadB64, sig] = token.split('.');
  let payload;
  try {
    payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(payloadB64)).getDataAsString();
  } catch (e) {
    return null;
  }
  if (signPayload_(payload) !== sig) return null;

  const [email, issuedAtStr] = payload.split('|');
  const issuedAt = Number(issuedAtStr);
  if (!email || !issuedAt || Date.now() - issuedAt > SESSION_MAX_AGE_MS) return null;

  const creds = getUserCredentials_()[email];
  if (!creds) return null;
  // Trocar a senha grava passwordChangedAt, invalidando tokens emitidos antes disso.
  if (creds.passwordChangedAt && issuedAt < creds.passwordChangedAt) return null;

  return email;
}

// Cache válido só durante ESTA execução (cada chamada do google.script.run roda
// num contexto isolado — variáveis globais voltam a undefined na próxima chamada,
// não vazam entre usuários/requisições). Sem esse cache, funções expostas que
// chamam OUTRAS funções expostas internamente (ex.: saveLancamento → initLancamentos,
// lancarTodosRecorrentes → lancarRecorrente) quebrariam, pois a chamada interna não
// tem como saber qual foi o token real passado pelo client na chamada externa.
let _authedEmail = null;

/**
 * Exige um token de sessão válido para prosseguir com a execução.
 * @param {string} token - Último argumento de toda chamada do client (ver runGas em Scripts.html).
 * @returns {string} O e-mail do usuário validado.
 * @throws {Error} Se o token for ausente, inválido ou expirado.
 */
function requireAuthorized_(token) {
  if (_authedEmail) return _authedEmail;
  const email = validateToken_(token);
  if (!email) {
    throw new Error('Sessão expirada. Faça login novamente.');
  }
  _authedEmail = email;
  return email;
}

/**
 * Define/troca a senha de um usuário. Sem credenciais cadastradas ainda (bootstrap
 * inicial), roda sem exigir sessão — para uso manual pelo Afonso no Editor do Apps
 * Script. Depois de existir ao menos uma credencial, passa a exigir sessão válida
 * (senão qualquer visitante do Web App poderia chamar esta função e sequestrar o login).
 * @param {string} token - Token de sessão válido (ignorado no bootstrap).
 * @param {string} email
 * @param {string} newPassword
 */
function setUserPassword_(token, email, newPassword) {
  const creds = getUserCredentials_();
  const bootstrapping = Object.keys(creds).length === 0;
  if (!bootstrapping) requireAuthorized_(token);

  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized || !newPassword) throw new Error('E-mail e senha são obrigatórios.');

  const salt = Utilities.getUuid();
  creds[normalized] = {
    salt,
    hash: hashPassword_(newPassword, salt),
    passwordChangedAt: Date.now(),
  };
  PropertiesService.getScriptProperties().setProperty('USER_CREDENTIALS', JSON.stringify(creds));
  return { ok: true };
}

/**
 * Valida se um texto não é vazio e se respeita o limite de caracteres.
 * @param {string} value - Valor a ser validado.
 * @param {string} field - Nome do campo para a mensagem de erro.
 * @param {number} [maxLen] - Tamanho máximo opcional.
 * @returns {string} Texto tratado (sem espaços extras nas bordas).
 * @throws {Error} Se vazio ou maior que o limite.
 */
function assertNonEmptyText_(value, field, maxLen) {
  const text = String(value || '').trim();
  if (!text) throw new Error(`${field} é obrigatório.`);
  if (maxLen && text.length > maxLen) throw new Error(`${field} excede ${maxLen} caracteres.`);
  return text;
}

/**
 * Normaliza um texto opcional, aplicando apenas validação de tamanho máximo se fornecido.
 * @param {string} value - Valor opcional.
 * @param {number} [maxLen] - Tamanho máximo opcional.
 * @returns {string} Texto tratado.
 * @throws {Error} Se maior que o limite.
 */
function normalizeOptionalText_(value, maxLen) {
  const text = String(value || '').trim();
  if (maxLen && text.length > maxLen) throw new Error(`Texto excede ${maxLen} caracteres.`);
  return text;
}

/**
 * Garante que o valor escolhido está dentro das opções permitidas.
 * @param {string} value - Valor selecionado.
 * @param {string[]} allowed - Array de valores permitidos.
 * @param {string} field - Nome do campo para a mensagem de erro.
 * @returns {string} O valor válido.
 * @throws {Error} Se o valor não estiver na lista.
 */
function normalizeChoice_(value, allowed, field) {
  const text = assertNonEmptyText_(value, field, 80);
  if (!allowed.includes(text)) throw new Error(`${field} inválido: ${text}`);
  return text;
}

/**
 * Valida valores monetários garantindo que são números positivos reais.
 * @param {number|string} value - Valor financeiro.
 * @param {string} field - Nome do campo.
 * @returns {number} Valor numérico com 2 casas decimais.
 * @throws {Error} Se não for um número válido, for negativo ou excessivo.
 */
function normalizeMoney_(value, field) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) throw new Error(`${field} deve ser maior que zero.`);
  if (num > 1000000) throw new Error(`${field} excede R$ 1.000.000 — verifique o valor digitado.`);
  return Number(num.toFixed(2));
}

/**
 * Valida o percentual de divisão de contas (de 0 a 100).
 * @param {number|string} value - Percentual informado.
 * @param {number} fallback - Valor padrão se estiver vazio.
 * @returns {number} O percentual garantido.
 * @throws {Error} Se fora do limite 0 a 100.
 */
function normalizePercent_(value, fallback) {
  const num = value === undefined || value === null || value === '' ? fallback : Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new Error('Percentual de Afonso deve estar entre 0 e 100.');
  }
  return Number(num.toFixed(2));
}

/**
 * Divide um valor entre Afonso e Mariana a partir do percentual de Afonso.
 * A parte de Mariana é o restante (valor - vlrAfonso), garantindo que a soma
 * das duas partes sempre feche exatamente com o valor original.
 * @param {number} valor - Valor total a dividir.
 * @param {number} pctAfonso - Percentual de Afonso (0 a 100).
 * @returns {{vlrAfonso: number, vlrMariana: number}} Partes de cada um, com 2 casas decimais.
 */
function calcularRateio_(valor, pctAfonso) {
  const vlrAfonso = Number(((valor * pctAfonso) / 100).toFixed(2));
  const vlrMariana = Number((valor - vlrAfonso).toFixed(2));
  return { vlrAfonso, vlrMariana };
}

/**
 * Normaliza e valida uma string de data (YYYY-MM-DD) convertendo-a para Date do meio-dia (evita fusos).
 * @param {string} value - Data em formato de string.
 * @param {string} field - Nome do campo.
 * @returns {Date} O objeto Date validado.
 * @throws {Error} Se o formato estiver errado.
 */
function normalizeDateValue_(value, field) {
  const text = assertNonEmptyText_(value, field, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new Error(`${field} deve usar o formato YYYY-MM-DD.`);
  }
  const date = new Date(`${text}T12:00:00`);
  if (Number.isNaN(date.getTime())) throw new Error(`${field} inválida.`);
  return date;
}

/**
 * Define qual a % do Afonso dependendo do responsável selecionado.
 * @param {string} resp - Responsável ('Afonso', 'Mariana', 'Casal', 'Emprestimo').
 * @returns {number} Percentual (100, 0 ou 50).
 */
function defaultPercentForResp_(resp) {
  return resp === 'Afonso' ? 100 : resp === 'Mariana' ? 0 : 50;
}

/**
 * Valida o input de Mês (1 a 12).
 * @param {number|string} value - Mês a avaliar.
 * @returns {number|undefined} Mês validado ou undefined se vazio.
 * @throws {Error} Se fora do limite.
 */
function normalizeMonth_(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 12) throw new Error('Mês inválido.');
  return num;
}

/**
 * Valida o input de Ano (2000 a 2100).
 * @param {number|string} value - Ano a avaliar.
 * @returns {number|undefined} Ano validado ou undefined se vazio.
 * @throws {Error} Se fora do limite.
 */
function normalizeYear_(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 2000 || num > 2100) throw new Error('Ano inválido.');
  return num;
}

/**
 * Centraliza toda a validação de dados antes de salvar um Lançamento na planilha.
 * @param {Object} data - Objeto vindo da interface do usuário.
 * @param {Object} [existing={}] - Objeto existente no banco (em caso de edição).
 * @returns {Object} Dados higienizados, tipados e seguros.
 */
function normalizeLancamentoInput_(data = {}, existing = {}) {
  const getValue = (key) => (data[key] !== undefined ? data[key] : existing[key]);

  const resp =
    data.resp !== undefined
      ? normalizeChoice_(data.resp, ['Afonso', 'Mariana', 'Casal', 'Emprestimo'], 'Responsavel')
      : existing.resp;
  const valor = data.valor !== undefined ? normalizeMoney_(data.valor, 'Valor') : existing.valor;

  const pctAfonso =
    data.pctAfonso !== undefined
      ? normalizePercent_(data.pctAfonso)
      : existing.pctAfonso !== undefined
        ? normalizePercent_(existing.pctAfonso)
        : defaultPercentForResp_(resp);

  return {
    data: data.data !== undefined ? normalizeDateValue_(data.data, 'Data') : existing.data,
    desc:
      data.desc !== undefined ? assertNonEmptyText_(data.desc, 'Descrição', 180) : existing.desc,
    cat: data.cat !== undefined ? assertNonEmptyText_(data.cat, 'Categoria', 120) : existing.cat,
    tipo:
      data.tipo !== undefined
        ? normalizeChoice_(data.tipo, ['Despesa', 'Receita'], 'Tipo')
        : existing.tipo,
    resp,
    forma:
      data.forma !== undefined
        ? assertNonEmptyText_(data.forma, 'Forma de pagamento', 80)
        : existing.forma,
    valor,
    conta: data.conta !== undefined ? assertNonEmptyText_(data.conta, 'Conta', 80) : existing.conta,
    obs: data.obs !== undefined ? normalizeOptionalText_(data.obs, 500) : existing.obs || '',
    mes: data.mes !== undefined ? normalizeMonth_(data.mes) : existing.mes,
    ano: data.ano !== undefined ? normalizeYear_(data.ano) : existing.ano,
    centroCusto:
      data.centroCusto !== undefined
        ? normalizeOptionalText_(data.centroCusto, 80)
        : existing.centroCusto || '',
    pctAfonso,
    fornecedor:
      data.fornecedor !== undefined
        ? normalizeOptionalText_(data.fornecedor, 140)
        : existing.fornecedor || '',
    dataPagamento:
      data.dataPagamento !== undefined && data.dataPagamento !== ''
        ? normalizeDateValue_(data.dataPagamento, 'Data de pagamento')
        : data.dataPagamento === ''
          ? ''
          : existing.dataPagamento,
    statusPagamento:
      data.statusPagamento !== undefined
        ? normalizeChoice_(data.statusPagamento, ['Pago', 'A Pagar'], 'Status de pagamento')
        : existing.statusPagamento,
  };
}

function setSpreadsheetId(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', id);
  return '✅ SPREADSHEET_ID configurado: ' + id;
}

// ── Config inicial (categorias / formas) ─────────────────────────
// Chamada pelo frontend no boot para popular os selects do formulário
function getConfig() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const cfg = ss.getSheetByName(SHEET.CFG);
  if (!cfg) return initConfig(ss);

  const catData = readSheetColumns_(cfg, 2, 1, 3).filter((r) => r[0]);
  const contaData = readSheetColumns_(cfg, 2, 5, 1)
    .filter((r) => r[0])
    .map((r) => r[0]);
  const emailData = readSheetColumns_(cfg, 2, 7, 1)
    .filter((r) => r[0])
    .map((r) => r[0]);
  let formaData = readSheetColumns_(cfg, 2, 9, 1)
    .filter((r) => r[0])
    .map((r) => r[0]);
  if (formaData.length === 0) {
    // Migração de planilhas antigas: formas de pagamento eram uma lista fixa no código.
    // Semeia a aba CONFIG uma única vez para que passem a ser editáveis dali em diante.
    formaData = ['Pix', 'Débito', 'Crédito', 'Dinheiro', 'Boleto', 'Débito Automático'];
    cfg.getRange(cfg.getLastRow() + 1, 9, formaData.length, 1).setValues(formaData.map((f) => [f]));
  }

  const orcSheet = ss.getSheetByName(SHEET.ORC);
  const orcData = orcSheet
    ? orcSheet
        .getDataRange()
        .getValues()
        .slice(1)
        .filter((r) => r[0] && r[1])
    : [];

  const ccSheet = ss.getSheetByName(SHEET.CENTROS);
  const ccData = ccSheet
    ? ccSheet
        .getDataRange()
        .getValues()
        .slice(1)
        .filter((r) => r[0])
    : [];

  const now = new Date();
  return {
    cats: catData.map((r) => ({ name: r[0], nivel1: r[1], nivel2: r[2] })),
    resps: ['Afonso', 'Mariana', 'Casal'],
    formas: formaData,
    contas: contaData,
    emails: emailData,
    orcamento: orcData.map((r) => ({ cat: r[0], orcado: r[1] })),
    centrosCusto: ccData.map((r) => ({
      id: r[0],
      nome: r[1],
      orcamentoTotal: Number(r[2]),
      dataLimite: r[3]
        ? Utilities.formatDate(new Date(r[3]), 'America/Sao_Paulo', 'dd/MM/yyyy')
        : '',
      status: r[4],
    })),
    currentMes: now.getMonth() + 1,
    currentAno: now.getFullYear(),
  };
}

// ── Adicionar Categoria ──────────────────────────────────────────
function addCategoria(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  try {
    const ss = getSpreadsheet();
    const cfg = ss.getSheetByName(SHEET.CFG);
    if (!cfg) return { ok: false, error: 'Aba CONFIG não encontrada' };
    const lastRow = cfg.getLastRow();
    cfg
      .getRange(lastRow + 1, 1, 1, 3)
      .setValues([[data.name, data.nivel1 || 'Outros', data.nivel2 || '']]);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * Adiciona uma nova forma de pagamento à lista em CONFIG (coluna I).
 * @param {string} nome
 * @returns {{ok: boolean, msg?: string}}
 */
function addFormaPagamento(nome) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const nomeTratado = String(nome || '').trim();
  if (!nomeTratado) return { ok: false, msg: 'Nome é obrigatório.' };
  const ss = getSpreadsheet();
  const cfg = ss.getSheetByName(SHEET.CFG);
  if (!cfg) return { ok: false, msg: 'Aba CONFIG não encontrada' };
  const existentes = readSheetColumns_(cfg, 2, 9, 1)
    .filter((r) => r[0])
    .map((r) => String(r[0]));
  if (existentes.includes(nomeTratado)) return { ok: false, msg: 'Essa forma de pagamento já existe.' };
  cfg.getRange(cfg.getLastRow() + 1, 9).setValue(nomeTratado);
  return { ok: true };
}

/**
 * Substitui um nome de categoria por outro em todas as linhas de uma aba que o usam,
 * numa única leitura/escrita em lote (evita uma chamada de API por linha).
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {number} colIndex - Índice da coluna da categoria (0-based).
 * @param {string} nomeAntigo
 * @param {string} nomeNovo
 */
function renomearCategoriaEmColuna_(sheet, colIndex, nomeAntigo, nomeNovo) {
  if (!sheet || sheet.getLastRow() < 2) return;
  const range = sheet.getRange(2, colIndex + 1, sheet.getLastRow() - 1, 1);
  const values = range.getValues();
  let changed = false;
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0]) === nomeAntigo) {
      values[i][0] = nomeNovo;
      changed = true;
    }
  }
  if (changed) range.setValues(values);
}

/**
 * Renomeia uma categoria e propaga o novo nome para LANCAMENTOS, RECORRENTES e ORÇAMENTO —
 * sem isso, o histórico antigo ficaria com o nome velho e pareceria uma categoria diferente.
 * @param {string} nomeAntigo
 * @param {{name: string, nivel1?: string, nivel2?: string}} data
 * @returns {{ok: boolean, msg?: string}}
 */
function editCategoria(nomeAntigo, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const nomeNovo = String(data.name || '').trim();
  if (!nomeNovo) return { ok: false, msg: 'Nome é obrigatório.' };
  const ss = getSpreadsheet();
  const cfg = ss.getSheetByName(SHEET.CFG);
  if (!cfg) return { ok: false, msg: 'Aba CONFIG não encontrada' };
  if (cfg.getLastRow() < 2) return { ok: false, msg: 'Categoria não encontrada' };

  const catValues = cfg.getRange(2, 1, cfg.getLastRow() - 1, 3).getValues();
  if (nomeNovo !== nomeAntigo && catValues.some((r) => String(r[0]) === nomeNovo)) {
    return { ok: false, msg: 'Já existe uma categoria com esse nome.' };
  }
  let found = false;
  for (let i = 0; i < catValues.length; i++) {
    if (String(catValues[i][0]) === nomeAntigo) {
      catValues[i][0] = nomeNovo;
      if (data.nivel1 !== undefined) catValues[i][1] = data.nivel1;
      if (data.nivel2 !== undefined) catValues[i][2] = data.nivel2;
      found = true;
      break;
    }
  }
  if (!found) return { ok: false, msg: 'Categoria não encontrada' };
  cfg.getRange(2, 1, catValues.length, 3).setValues(catValues);

  if (nomeNovo !== nomeAntigo) {
    renomearCategoriaEmColuna_(ss.getSheetByName(SHEET.LANC), LANC_COL.CAT, nomeAntigo, nomeNovo);
    renomearCategoriaEmColuna_(ss.getSheetByName(SHEET.RECORR), 2, nomeAntigo, nomeNovo);
    renomearCategoriaEmColuna_(ss.getSheetByName(SHEET.ORC), 0, nomeAntigo, nomeNovo);
  }
  return { ok: true };
}

/**
 * Remove uma categoria da lista de opções em CONFIG. Não apaga o histórico —
 * lançamentos antigos mantêm o nome da categoria (mesmo princípio usado em Empréstimos/Projetos).
 * Limpa só as colunas A-C da linha (categoria), preservando conta/e-mail que possam
 * estar guardados nas colunas E/G dessa mesma linha (o layout de CONFIG é compartilhado).
 * @param {string} nome
 * @returns {{ok: boolean, msg?: string}}
 */
function deleteCategoria(nome) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const cfg = ss.getSheetByName(SHEET.CFG);
  if (!cfg) return { ok: false, msg: 'Aba CONFIG não encontrada' };
  if (cfg.getLastRow() < 2) return { ok: false, msg: 'Categoria não encontrada' };
  const rows = cfg.getRange(2, 1, cfg.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === nome) {
      cfg.getRange(i + 2, 1, 1, 3).clearContent();
      return { ok: true };
    }
  }
  return { ok: false, msg: 'Categoria não encontrada' };
}


// ── Relatório Mensal (trigger automático) ────────────────────────
// Triggers de tempo (ScriptApp.newTrigger) rodam sem nenhum usuário logado —
// não têm token de sessão para passar às funções internas guardadas por
// requireAuthorized_. Como só o Afonso consegue criar esses triggers (via
// setupTriggers(), que já exige sessão), é seguro pré-autenticar aqui como o
// dono do script — usando _authedEmail (cache válido só nesta execução, ver
// requireAuthorized_) em vez de mudar a checagem de auth em si.
function sendMonthlyReport() {
  _authedEmail = (Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  const now = new Date();
  const mes = now.getMonth() === 0 ? 12 : now.getMonth();
  const ano = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const mesNome = MONTH_NAMES[mes - 1];

  const data = getMonthlyReportFromSheets_(mes, ano);

  const cfg = getConfig();
  if (!cfg.emails || !cfg.emails.filter(Boolean).length) {
    Logger.log('Nenhum email configurado na aba CONFIG (coluna G)');
    return;
  }

  const catRows = Object.entries(data.byCat || {})
    .sort((a, b) => b[1] - a[1])
    .map(
      ([c, v]) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escHtml_(c)}</td><td style="text-align:right;padding:8px 0;border-bottom:1px solid #eee;font-weight:bold">R$ ${v.toFixed(2)}</td></tr>`
    )
    .join('');

  const projRows = (data.projetos || [])
    .map(
      (p) => `<tr>
      <td style="padding:8px 0;border-bottom:1px solid #eee">${escHtml_(p.nome || p.id)}</td>
      <td style="text-align:right;padding:8px 0;border-bottom:1px solid #eee">
        R$ ${(p.totalGasto || 0).toFixed(2)} / R$ ${(p.orcamentoTotal || 0).toFixed(2)}
        <span style="color:${(p.totalGasto || 0) > (p.orcamentoTotal || 0) * 0.8 ? '#C62828' : '#2E7D32'};font-weight:bold">
          (${p.orcamentoTotal > 0 ? (((p.totalGasto || 0) / p.orcamentoTotal) * 100).toFixed(0) : 0}%)
        </span>
      </td>
    </tr>`
    )
    .join('');

  const loanRows = (data.emprestimos || [])
    .map(
      (l) => `<tr>
      <td style="padding:8px 0;border-bottom:1px solid #eee">${escHtml_(l.credor || l.id)}</td>
      <td style="text-align:right;padding:8px 0;border-bottom:1px solid #eee;font-weight:bold">
        Disponível: R$ ${((l.valorTotal || 0) - (l.totalUsado || 0)).toFixed(2)}
        <br><span style="font-size:11px;color:#607D8B">${l.valorTotal > 0 ? (((l.totalUsado || 0) / l.valorTotal) * 100).toFixed(0) : 0}% utilizado</span>
      </td>
    </tr>`
    )
    .join('');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#fff">
      <div style="background:#0F0F1A;padding:28px;text-align:center">
        <h2 style="color:white;margin:0;font-size:22px">💰 Relatório Mensal</h2>
        <p style="color:#aaa;margin:8px 0 0">${mesNome} / ${ano}</p>
      </div>
      <div style="padding:24px">
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
          <tr>
            <td style="padding:16px;background:#E8F5E9;border-radius:8px;vertical-align:top">
              <div style="font-size:12px;color:#2E7D32">RECEITA</div>
              <div style="font-size:22px;font-weight:bold;color:#2E7D32">R$ ${(data.receita || 0).toFixed(2)}</div>
            </td>
            <td style="width:8px"></td>
            <td style="padding:16px;background:#FFEBEE;border-radius:8px;vertical-align:top">
              <div style="font-size:12px;color:#C62828">DESPESAS</div>
              <div style="font-size:22px;font-weight:bold;color:#C62828">R$ ${(data.despesa || 0).toFixed(2)}</div>
            </td>
          </tr>
          <tr><td colspan="3" style="height:8px"></td></tr>
          <tr>
            <td style="padding:16px;background:#E3F2FD;border-radius:8px;vertical-align:top">
              <div style="font-size:12px;color:#1565C0">SALDO</div>
              <div style="font-size:22px;font-weight:bold;color:#1565C0">R$ ${(data.saldo || 0).toFixed(2)}</div>
            </td>
            <td style="width:8px"></td>
            <td style="padding:16px;background:#FFF3E0;border-radius:8px;vertical-align:top">
              <div style="font-size:12px;color:#E65100">POUPANÇA</div>
              <div style="font-size:22px;font-weight:bold;color:#E65100">${((data.poupanca || 0) * 100).toFixed(1)}%</div>
            </td>
          </tr>
        </table>
        <h3 style="color:#37474F;margin:24px 0 12px">Por Responsável</h3>
        <table style="width:100%">
          <tr><td style="color:#1565C0">👤 Afonso</td><td style="text-align:right;font-weight:bold;color:#1565C0">R$ ${(data.totalAf || 0).toFixed(2)}</td></tr>
          <tr><td style="color:#AD1457">👩 Mariana</td><td style="text-align:right;font-weight:bold;color:#AD1457">R$ ${(data.totalMr || 0).toFixed(2)}</td></tr>
        </table>
        ${catRows ? `<h3 style="color:#37474F;margin:24px 0 12px">Por Categoria</h3><table style="width:100%">${catRows}</table>` : ''}
        ${projRows ? `<h3 style="color:#37474F;margin:24px 0 12px">🏗️ Projetos</h3><table style="width:100%">${projRows}</table>` : ''}
        ${loanRows ? `<h3 style="color:#37474F;margin:24px 0 12px">💳 Empréstimos</h3><table style="width:100%">${loanRows}</table>` : ''}
        <p style="color:#9E9E9E;font-size:11px;margin-top:24px;text-align:center">
          Gerado automaticamente · ${data.count || 0} lançamentos · ERP v3.1
        </p>
      </div>
    </div>`;

  cfg.emails.filter(Boolean).forEach((e) => {
    MailApp.sendEmail({
      to: e,
      subject: `💰 Relatório ${mesNome}/${ano} — Finanças do Casal`,
      htmlBody: html,
    });
  });
  Logger.log('Relatório enviado para: ' + cfg.emails.filter(Boolean).join(', '));
}

// ── Fallback: dados do relatório via Sheets ──────────────────────
function getMonthlyReportFromSheets_(mes, ano) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet)
    return {
      receita: 0,
      despesa: 0,
      saldo: 0,
      poupanca: 0,
      totalAf: 0,
      totalMr: 0,
      byCat: {},
      count: 0,
      projetos: getProjetos(),
      emprestimos: getEmprestimos(),
    };

  const rows = sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .filter((r) => r[LANC_COL.DATA] && Number(r[LANC_COL.MES]) === Number(mes) && Number(r[LANC_COL.ANO]) === Number(ano));

  const receita = rows.filter((r) => r[LANC_COL.TIPO] === 'Receita').reduce((s, r) => s + Number(r[LANC_COL.VALOR]), 0);
  const despesa = rows.filter((r) => r[LANC_COL.TIPO] === 'Despesa').reduce((s, r) => s + Number(r[LANC_COL.VALOR]), 0);
  const totalAf = rows.filter((r) => r[LANC_COL.TIPO] === 'Despesa').reduce((s, r) => s + Number(r[LANC_COL.VLR_AF]), 0);
  const totalMr = rows.filter((r) => r[LANC_COL.TIPO] === 'Despesa').reduce((s, r) => s + Number(r[LANC_COL.VLR_MR]), 0);
  const byCat = {};
  rows
    .filter((r) => r[LANC_COL.TIPO] === 'Despesa')
    .forEach((r) => {
      const g = String(r[LANC_COL.CAT]).split(' - ')[0];
      byCat[g] = (byCat[g] || 0) + Number(r[LANC_COL.VALOR]);
    });
  return {
    receita,
    despesa,
    saldo: receita - despesa,
    poupanca: receita > 0 ? (receita - despesa) / receita : 0,
    totalAf,
    totalMr,
    byCat,
    count: rows.length,
    projetos: getProjetos(),
    emprestimos: getEmprestimos(),
  };
}

// ── Resumo Semanal ───────────────────────────────────────────────
// Mesmo motivo do sendMonthlyReport acima: trigger de tempo, sem sessão de usuário.
function sendWeeklySummary() {
  _authedEmail = (Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  const now = new Date();
  const mes = now.getMonth() + 1;
  const ano = now.getFullYear();
  const cfg = getConfig();
  if (!cfg.emails || !cfg.emails.filter(Boolean).length) return;

  const data = getMonthlyReportFromSheets_(mes, ano);
  const aPagar = getContasAPagarDoMes_(mes, ano);
  const recPendentes = getRecorrentesPendentesDoMes_(mes, ano);

  const aPagarHtml = aPagar.length
    ? `<p><b>🟡 A Pagar este mês (${aPagar.length}):</b></p>
       <ul>${aPagar.map((t) => `<li>${escHtml_(t.descricao)} — R$ ${t.valor.toFixed(2)}</li>`).join('')}</ul>`
    : '';
  const recHtml = recPendentes.length
    ? `<p><b>📅 Fixos ainda não lançados este mês (${recPendentes.length}):</b></p>
       <ul>${recPendentes.map((r) => `<li>${escHtml_(r.descricao)} — R$ ${r.valor.toFixed(2)} (dia ${r.diaVencimento})</li>`).join('')}</ul>`
    : '';

  const html = `
    <div style="font-family:Arial;padding:20px;max-width:480px">
      <h3 style="color:#1A1A2E">📊 Resumo Semanal — Finanças do Casal</h3>
      <p>Mês atual (${MONTH_NAMES[mes - 1]}/${ano}):</p>
      <ul>
        <li>Receita: <b>R$ ${(data.receita || 0).toFixed(2)}</b></li>
        <li>Despesas: <b>R$ ${(data.despesa || 0).toFixed(2)}</b></li>
        <li>Saldo: <b>R$ ${(data.saldo || 0).toFixed(2)}</b></li>
        <li>Taxa poupança: <b>${((data.poupanca || 0) * 100).toFixed(1)}%</b></li>
        <li>Lançamentos: <b>${data.count || 0}</b></li>
      </ul>
      ${aPagarHtml}
      ${recHtml}
    </div>`;

  cfg.emails.filter(Boolean).forEach((e) => {
    MailApp.sendEmail({ to: e, subject: '📊 Resumo Semanal — Finanças do Casal', htmlBody: html });
  });
}

/**
 * Lançamentos "A Pagar" do mês/ano informado, para o resumo semanal por e-mail.
 * @returns {Array<{descricao: string, valor: number}>}
 */
function getContasAPagarDoMes_(mes, ano) {
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return [];
  return sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .filter(
      (r) =>
        r[LANC_COL.DATA] &&
        Number(r[LANC_COL.MES]) === Number(mes) &&
        Number(r[LANC_COL.ANO]) === Number(ano) &&
        r[LANC_COL.STATUS_PAG] === 'A Pagar'
    )
    .map((r) => ({ descricao: String(r[LANC_COL.DESC] || ''), valor: Number(r[LANC_COL.VALOR]) || 0 }));
}

/**
 * Recorrentes ativos ainda não lançados no mês/ano informado, para o resumo semanal.
 * @returns {Array<{descricao: string, valor: number, diaVencimento: number}>}
 */
function getRecorrentesPendentesDoMes_(mes, ano) {
  const jaLancados = new Set(getRecorrentesStatus(mes, ano));
  return getRecorrentes()
    .filter((r) => r.ativo && !jaLancados.has(r._id))
    .map((r) => ({ descricao: r.descricao, valor: r.valor, diaVencimento: r.diaVencimento }));
}

// ── Triggers ─────────────────────────────────────────────────────
function setupTriggers() {
  requireAuthorized_(arguments[arguments.length - 1]);
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendMonthlyReport').timeBased().onMonthDay(1).atHour(8).create();
  ScriptApp.newTrigger('sendWeeklySummary')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(8)
    .create();
  return '✅ Triggers configurados!';
}

// ── Inicializar Planilha (backup structure) ──────────────────────
function initSpreadsheet() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  initConfig(ss);
  initLancamentos(ss);
  initOrcamento(ss);
  initCentrosCusto(ss);
  initCotacoes(ss);
  initEmprestimos(ss);
  garantirLuaDeMel_(ss);
  garantirEmprestimoApartamento_(ss);
  return '✅ Planilha inicializada!';
}

// ── Init helpers (mantidos para compatibilidade e backup) ────────
function initConfig(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.CFG);
  if (!s) s = ss.insertSheet(SHEET.CFG);
  s.clearContents();
  const cats = [
    ['CATEGORIA', 'NÍVEL 1', 'NÍVEL 2', '', 'CONTA / BANCO', '', 'E-MAIL'],
    [
      'Moradia - Financiamento',
      'Despesa Fixa',
      'Moradia',
      '',
      'Nubank - Afonso',
      '',
      'afonso@gmail.com',
    ],
    [
      'Moradia - Condomínio',
      'Despesa Fixa',
      'Moradia',
      '',
      'Nubank - Mariana',
      '',
      'mariana@gmail.com',
    ],
    ['Moradia - IPTU', 'Despesa Fixa', 'Moradia', '', 'Itaú - Afonso'],
    ['Moradia - Luz', 'Despesa Fixa', 'Moradia', '', 'Inter - Mariana'],
    ['Moradia - Água', 'Despesa Fixa', 'Moradia', '', 'Conta Conjunta'],
    ['Moradia - Gás', 'Despesa Fixa', 'Moradia', '', 'Caixinha Casal'],
    ['Moradia - Internet/TV', 'Despesa Fixa', 'Moradia'],
    ['Moradia - Manutenção', 'Despesa Variável', 'Moradia'],
    ['Educação', 'Despesa Fixa', 'Educação'],
    ['Saúde - Plano de Saúde', 'Despesa Fixa', 'Saúde'],
    ['Assinaturas/Streaming', 'Despesa Fixa', 'Digital'],
    ['Alimentação - Supermercado', 'Despesa Variável', 'Alimentação'],
    ['Alimentação - Restaurante', 'Despesa Variável', 'Alimentação'],
    ['Alimentação - Delivery', 'Despesa Variável', 'Alimentação'],
    ['Transporte - Combustível', 'Despesa Variável', 'Transporte'],
    ['Transporte - Estacionamento', 'Despesa Variável', 'Transporte'],
    ['Transporte - Aplicativo', 'Despesa Variável', 'Transporte'],
    ['Saúde - Farmácia', 'Despesa Variável', 'Saúde'],
    ['Saúde - Consultas/Exames', 'Despesa Variável', 'Saúde'],
    ['Lazer - Entretenimento', 'Despesa Variável', 'Lazer'],
    ['Lazer - Viagens/Passeios', 'Despesa Variável', 'Lazer'],
    ['Vestuário', 'Despesa Variável', 'Pessoal'],
    ['Cuidados Pessoais', 'Despesa Variável', 'Pessoal'],
    ['Pets', 'Despesa Variável', 'Pessoal'],
    ['Outros', 'Despesa Variável', 'Geral'],
    ['Casamento - Buffet', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Vestido', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Alianças', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Flores', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Cerimônia', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Decoração', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Fotografia', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Musica/DJ', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Convites', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Trajes Noivo', 'Projeto - Evento', 'Casamento'],
    ['Casamento - Outros', 'Projeto - Evento', 'Casamento'],
    ['Reforma - Materiais', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Mão de Obra', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Arquitetura', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Piso/Revestimento', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Elétrica', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Hidráulica', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Marcenaria', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Pintura', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Fretes/Logística', 'Projeto - Construção', 'Reforma'],
    ['Reforma - Outros', 'Projeto - Construção', 'Reforma'],
    ['Empréstimo - Amortização', 'Passivo', 'Empréstimo'],
    ['Empréstimo - Juros', 'Passivo', 'Empréstimo'],
    ['Poupança/Reserva', 'Investimento', 'Poupança'],
    ['Investimento - CDB/RDB', 'Investimento', 'Renda Fixa'],
    ['Investimento - FII/Ações', 'Investimento', 'Renda Variável'],
    ['Receita - Salário Afonso', 'Receita', 'Salário'],
    ['Receita - Salário Mariana', 'Receita', 'Salário'],
    ['Receita - Extra', 'Receita', 'Complementar'],
    ['Receita - Empréstimo Reforma', 'Receita', 'Passivo'],
  ];
  s.getRange(1, 1, cats.length, 7).setValues(
    cats.map((r) => {
      while (r.length < 7) r.push('');
      return r;
    })
  );
  s.getRange(1, 9).setValue('FORMA PAGAMENTO');
  const formasIniciais = ['Pix', 'Débito', 'Crédito', 'Dinheiro', 'Boleto', 'Débito Automático'];
  s.getRange(2, 9, formasIniciais.length, 1).setValues(formasIniciais.map((f) => [f]));
  return s;
}

function initLancamentos(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.LANC);
  if (!s) s = ss.insertSheet(SHEET.LANC);
  const COLS = [
    'Data',
    'Descrição',
    'Categoria',
    'Tipo',
    'Responsável',
    'Forma Pag.',
    'Valor',
    'Conta',
    'Obs.',
    'Mês',
    'Ano',
    'Vlr.Afonso',
    'Vlr.Mariana',
    'CentroCusto',
    '%Afonso',
    'Fornecedor',
    'FirestoreID',
    'DataPagamento',
    'StatusPagamento',
  ];
  if (s.getLastRow() === 0) {
    s.getRange(1, 1, 1, 19).setValues([COLS]);
    s.getRange('A1:S1').setFontWeight('bold');
  } else if (!s.getRange(1, 14).getValue()) {
    s.getRange(1, 14, 1, 6).setValues([COLS.slice(13)]);
    s.getRange('N1:S1').setFontWeight('bold');
  } else if (!s.getRange(1, 18).getValue()) {
    s.getRange(1, 18, 1, 2).setValues([['DataPagamento', 'StatusPagamento']]);
    s.getRange('R1:S1').setFontWeight('bold');
  }
  return s;
}

function initOrcamento(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.ORC);
  if (!s) s = ss.insertSheet(SHEET.ORC);
  s.clearContents();
  const rows = [
    ['CATEGORIA', 'ORÇADO (R$)'],
    ['Moradia - Financiamento', 2800],
    ['Moradia - Condomínio', 820],
    ['Moradia - IPTU', 150],
    ['Moradia - Luz', 180],
    ['Moradia - Água', 90],
    ['Moradia - Gás', 60],
    ['Moradia - Internet/TV', 130],
    ['Moradia - Manutenção', 100],
    ['Alimentação - Supermercado', 800],
    ['Alimentação - Restaurante', 300],
    ['Alimentação - Delivery', 150],
    ['Transporte - Combustível', 400],
    ['Transporte - Aplicativo', 100],
    ['Saúde - Plano de Saúde', 500],
    ['Saúde - Farmácia', 100],
    ['Saúde - Consultas/Exames', 150],
    ['Lazer - Entretenimento', 200],
    ['Lazer - Viagens/Passeios', 300],
    ['Vestuário', 300],
    ['Assinaturas/Streaming', 100],
    ['Cuidados Pessoais', 150],
    ['Poupança/Reserva', 1000],
    ['Outros', 200],
  ];
  s.getRange(1, 1, rows.length, 2).setValues(rows);
  return s;
}


function initCentrosCusto(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.CENTROS);
  if (!s) s = ss.insertSheet(SHEET.CENTROS);
  s.clearContents();
  s.getRange(1, 1, 4, 5).setValues([
    ['ID_CC', 'NOME', 'ORÇAMENTO_TOTAL (R$)', 'DATA_LIMITE', 'STATUS'],
    ['CC_ROTINA', 'Rotina do Casal', 0, '', 'Ativo'],
    ['CC_CASAMENTO', 'Casamento - Set/2026', 80000, new Date('2026-09-30'), 'Ativo'],
    ['CC_REFORMA', 'Reforma Portal Michelangelo', 150000, new Date('2026-12-31'), 'Ativo'],
  ]);
  return s;
}

function initCotacoes(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.COTACOES);
  if (!s) s = ss.insertSheet(SHEET.COTACOES);
  if (s.getLastRow() === 0) {
    s.getRange(1, 1, 1, 12).setValues([
      [
        'FirestoreID',
        'Fornecedor',
        'Descricao',
        'CentroCusto',
        'Categoria',
        'Valor_Cotado',
        'Status',
        'Vencedor',
        'Data_Registro',
        'Grupo',
        'ArquivoURL',
        'ArquivoID',
      ],
    ]);
    s.getRange('A1:L1').setFontWeight('bold');
  } else if (!s.getRange(1, 11).getValue()) {
    s.getRange(1, 11, 1, 2).setValues([['ArquivoURL', 'ArquivoID']]);
    s.getRange('K1:L1').setFontWeight('bold');
  }
  return s;
}

function initEmprestimos(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.EMPREST);
  if (!s) s = ss.insertSheet(SHEET.EMPREST);
  s.clearContents();
  s.getRange(1, 1, 2, 8).setValues([
    [
      'ID_Emprestimo',
      'Credor',
      'Valor_Total',
      'Taxa_Juros_Mensal_%',
      'Parcelas_Total',
      'Data_Inicio',
      'Conta_Virtual',
      'CentrosCusto',
    ],
    [
      'EMPR_REFORMA',
      'Banco (configure)',
      '120000',
      1.2,
      120,
      new Date('2025-01-01'),
      'Saldo Empréstimo Reforma',
      'CC_REFORMA,CC_CASAMENTO',
    ],
  ]);
  return s;
}

// ═══════════════════════════════════════════════════════════════
//  API ENDPOINTS (Backend) — Google Sheets CRUD
// ═══════════════════════════════════════════════════════════════

/**
 * Converte um objeto Date para string no formato ISO.
 * @param {*} v - Valor a ser processado.
 * @returns {*} String ISO se for Date, ou o valor original.
 */
function toIso_(v) {
  return v instanceof Date ? v.toISOString() : v;
}

/**
 * Escapa texto para uso seguro em corpos de e-mail HTML (evita injeção via campos livres da planilha).
 * @param {*} v - Valor a escapar.
 * @returns {string} Texto seguro para HTML.
 */
function escHtml_(v) {
  return String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Clona um dado para limpá-lo de referências cruzadas e funções, preparando-o para o frontend.
 * @param {*} v - Qualquer dado suportado por JSON.
 * @returns {*} Cópia higienizada do dado.
 */
function safe_(v) {
  return JSON.parse(JSON.stringify(v));
}

function findRowById_(sheet, idColIndex, id) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][idColIndex]) === String(id)) return i + 1;
  }
  return -1;
}

/**
 * Serializa o par find-row → write-row contra edições/exclusões concorrentes (Afonso e Mariana
 * podem ter a página aberta ao mesmo tempo). Apps Script libera o lock sozinho ao fim da execução.
 * @returns {GoogleAppsScript.Lock.Lock} Lock já adquirido.
 */
function acquireLock_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  return lock;
}

/**
 * Lê um bloco de colunas até a última linha preenchida da aba (sem limite fixo de linhas).
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet - Aba a ler.
 * @param {number} startRow - Primeira linha (1-based) a incluir.
 * @param {number} startCol - Primeira coluna (1-based) a incluir.
 * @param {number} numCols - Quantidade de colunas a ler.
 * @returns {Array<Array>} Linhas de valores, ou [] se a aba não tiver dados a partir de startRow.
 */
function readSheetColumns_(sheet, startRow, startCol, numCols) {
  const lastRow = sheet.getLastRow();
  if (lastRow < startRow) return [];
  return sheet.getRange(startRow, startCol, lastRow - startRow + 1, numCols).getValues();
}

/**
 * Helper para padronizar a leitura de uma linha da aba LANC (Lançamentos).
 * Evita duplicação de mapeamento nas buscas de transações.
 * @param {Array} r Linha do Google Sheets
 * @returns {Object} Objeto Lancamento padronizado
 */
function mapRowToLancamento(r) {
  return {
    data: toIso_(r[LANC_COL.DATA]),
    descricao: String(r[LANC_COL.DESC] || ''),
    categoria: String(r[LANC_COL.CAT] || ''),
    tipo: String(r[LANC_COL.TIPO] || ''),
    resp: String(r[LANC_COL.RESP] || ''),
    formaPagamento: String(r[LANC_COL.FORMA] || ''),
    valor: Number(r[LANC_COL.VALOR] || 0),
    contaId: String(r[LANC_COL.CONTA] || ''),
    obs: String(r[LANC_COL.OBS] || ''),
    mes: Number(r[LANC_COL.MES] || 0),
    ano: Number(r[LANC_COL.ANO] || 0),
    vlrAfonso: Number(r[LANC_COL.VLR_AF] || 0),
    vlrMariana: Number(r[LANC_COL.VLR_MR] || 0),
    projetoId: String(r[LANC_COL.CENTRO] || ''),
    pctAfonso: Number(r[LANC_COL.PCT_AF] || 0),
    fornecedor: String(r[LANC_COL.FORN] || ''),
    _id: String(r[LANC_COL.FID] || ''),
    dataPagamento: toIso_(r[LANC_COL.DT_PAG] || r[LANC_COL.DATA]),
    statusPagamento: String(r[LANC_COL.STATUS_PAG] || 'Pago'),
  };
}

function getTransacoes(mes, ano) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0] && Number(r[9]) === Number(mes) && Number(r[10]) === Number(ano))
      .map(mapRowToLancamento)
  );
}

// ── Acertos de Contas: registra transferências reais entre o casal ──
// que quitam (total ou parcialmente) o saldo de equidade acumulado.
function initAcertos_(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.ACERTOS);
  if (!s) {
    s = ss.insertSheet(SHEET.ACERTOS);
    s.getRange(1, 1, 1, 6).setValues([['ID', 'Data', 'De', 'Para', 'Valor', 'Obs']]);
    s.getRange('A1:F1').setFontWeight('bold');
  }
  return s;
}

/**
 * Registra que uma pessoa pagou a outra para quitar parte do saldo de equidade.
 * @param {{de: string, para: string, valor: number, obs?: string}} data
 * @returns {{ok: boolean, _id?: string, msg?: string}}
 */
function saveAcerto(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const de = data.de === 'Afonso' || data.de === 'Mariana' ? data.de : null;
  const para = data.para === 'Afonso' || data.para === 'Mariana' ? data.para : null;
  const valor = Number(data.valor || 0);
  if (!de || !para || de === para) return { ok: false, msg: 'De/Para inválidos.' };
  if (!(valor > 0)) return { ok: false, msg: 'Valor deve ser maior que zero.' };

  const ss = getSpreadsheet();
  const s = initAcertos_(ss);
  const id = Utilities.getUuid();
  s.appendRow([id, new Date(), de, para, valor, data.obs || '']);
  return { ok: true, _id: id };
}

function getAcertos() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.ACERTOS);
  if (!s) return [];
  return safe_(
    s
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => ({
        _id: String(r[0]),
        data: toIso_(r[1]),
        de: String(r[2] || ''),
        para: String(r[3] || ''),
        valor: Number(r[4] || 0),
        obs: String(r[5] || ''),
      }))
  );
}

/**
 * Corrige um acerto já registrado (valor errado, pessoa errada, etc.).
 * @param {string} id - ID do acerto.
 * @param {{de: string, para: string, valor: number, obs?: string}} data
 * @returns {{ok: boolean, msg?: string}}
 */
function editAcerto(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const de = data.de === 'Afonso' || data.de === 'Mariana' ? data.de : null;
  const para = data.para === 'Afonso' || data.para === 'Mariana' ? data.para : null;
  const valor = Number(data.valor || 0);
  if (!de || !para || de === para) return { ok: false, msg: 'De/Para inválidos.' };
  if (!(valor > 0)) return { ok: false, msg: 'Valor deve ser maior que zero.' };

  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.ACERTOS);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Acerto não encontrado' };
  s.getRange(rowNum, 3).setValue(de);
  s.getRange(rowNum, 4).setValue(para);
  s.getRange(rowNum, 5).setValue(valor);
  s.getRange(rowNum, 6).setValue(data.obs || '');
  return { ok: true };
}

function deleteAcerto(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.ACERTOS);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Acerto não encontrado' };
  s.deleteRow(rowNum);
  return { ok: true };
}

// ── Saldo de Equidade entre o Casal ─────────────────────────────
// Calcula cumulativamente quem adiantou mais do que a parte combinada.
// resp='Afonso' → Afonso pagou → Mariana deve sua parte; e vice-versa.
// resp='Emprestimo'/'Casal' → dinheiro conjunto → sem efeito no saldo.
// Acertos já registrados (transferências reais entre os dois) descontam desse saldo.
function getSaldoEquidade() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return safe_({ saldoAfonso: 0, quemDeve: null, quemRecebe: null, valor: 0, equilibrado: true });

  let saldoAfonso = 0;
  sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .filter((r) => r[LANC_COL.DATA] && r[LANC_COL.TIPO] === 'Despesa' && String(r[LANC_COL.STATUS_PAG] || 'Pago') === 'Pago')
    .forEach((r) => {
      const resp = String(r[LANC_COL.RESP] || '');
      const vlrAf = Number(r[LANC_COL.VLR_AF] || 0);
      const vlrMr = Number(r[LANC_COL.VLR_MR] || 0);
      if (resp === 'Afonso') saldoAfonso += vlrMr;
      else if (resp === 'Mariana') saldoAfonso -= vlrAf;
    });

  getAcertos().forEach((a) => {
    if (a.de === 'Mariana' && a.para === 'Afonso') saldoAfonso -= a.valor;
    else if (a.de === 'Afonso' && a.para === 'Mariana') saldoAfonso += a.valor;
  });

  const abs = Math.abs(saldoAfonso);
  const equilibrado = abs < 0.01;
  return safe_({
    saldoAfonso,
    quemDeve: equilibrado ? null : saldoAfonso > 0 ? 'Mariana' : 'Afonso',
    quemRecebe: equilibrado ? null : saldoAfonso > 0 ? 'Afonso' : 'Mariana',
    valor: abs,
    equilibrado,
  });
}

function garantirLuaDeMel_(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const sheet = ss.getSheetByName(SHEET.CENTROS);
  if (!sheet) return;
  const ids = sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .map((r) => String(r[0]));
  if (!ids.includes('CC_LUA_DE_MEL')) {
    sheet.appendRow(['CC_LUA_DE_MEL', 'Lua de Mel 🌴', 20000, '', 'Ativo']);
  }
}

function getProjetos() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const ccSheet = ss.getSheetByName(SHEET.CENTROS);
  if (!ccSheet) return [];

  // Calcula totais diretamente de LANCAMENTOS para sempre refletir o estado real
  const lancSheet = ss.getSheetByName(SHEET.LANC);
  const totais = {};
  if (lancSheet) {
    lancSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[LANC_COL.DATA] && r[LANC_COL.TIPO] === 'Despesa' && r[LANC_COL.CENTRO])
      .forEach((r) => {
        const cc = String(r[LANC_COL.CENTRO]);
        if (!totais[cc]) totais[cc] = { gasto: 0, af: 0, mr: 0 };
        totais[cc].gasto += Number(r[LANC_COL.VALOR] || 0);
        totais[cc].af += Number(r[LANC_COL.VLR_AF] || 0);
        totais[cc].mr += Number(r[LANC_COL.VLR_MR] || 0);
      });
  }

  return safe_(
    ccSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => {
        const id = String(r[0]);
        const t = totais[id] || { gasto: 0, af: 0, mr: 0 };
        return {
          id,
          nome: String(r[1] || ''),
          orcamentoTotal: Number(r[2] || 0),
          dataLimite: toIso_(r[3]),
          status: String(r[4] || ''),
          totalGasto: t.gasto,
          totalAf: t.af,
          totalMr: t.mr,
        };
      })
  );
}

/**
 * Cria um novo projeto (Centro de Custo). Gera um ID único a partir do nome (ex: CC_VIAGEM).
 * @param {{nome: string, orcamentoTotal?: number, dataLimite?: string}} data
 * @returns {{ok: boolean, _id?: string, msg?: string}}
 */
function saveProjeto(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const nome = String(data.nome || '').trim();
  if (!nome) return { ok: false, msg: 'Nome é obrigatório.' };
  const ss = getSpreadsheet();
  let s = ss.getSheetByName(SHEET.CENTROS);
  if (!s) s = initCentrosCusto(ss);
  const existentes = s
    .getDataRange()
    .getValues()
    .slice(1)
    .map((r) => String(r[0]));
  const base =
    'CC_' +
    nome
      .toUpperCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  let id = base;
  let n = 2;
  while (existentes.includes(id)) {
    id = base + '_' + n;
    n++;
  }
  s.appendRow([id, nome, Number(data.orcamentoTotal || 0), data.dataLimite ? new Date(data.dataLimite + 'T12:00:00') : '', 'Ativo']);
  return { ok: true, _id: id };
}

/**
 * Exclui um projeto (Centro de Custo). Não apaga lançamentos históricos vinculados —
 * eles continuam existindo, só deixam de aparecer agrupados sob este projeto.
 * @param {string} id
 * @returns {{ok: boolean, msg?: string}}
 */
function deleteProjeto(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  if (id === 'CC_ROTINA') return { ok: false, msg: 'O projeto Rotina não pode ser excluído.' };
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.CENTROS);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Projeto não encontrado' };
  s.deleteRow(rowNum);
  return { ok: true };
}

/**
 * Edita nome, orçamento e prazo de um projeto (Centro de Custo) existente.
 * @param {string} id - ID do centro de custo (ex: CC_CASAMENTO).
 * @param {{nome?: string, orcamentoTotal?: number, dataLimite?: string}} data
 * @returns {{ok: boolean, msg?: string}}
 */
function editProjeto(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.CENTROS);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Projeto não encontrado' };
  if (data.nome !== undefined) s.getRange(rowNum, 2).setValue(data.nome);
  if (data.orcamentoTotal !== undefined) s.getRange(rowNum, 3).setValue(Number(data.orcamentoTotal || 0));
  if (data.dataLimite !== undefined)
    s.getRange(rowNum, 4).setValue(data.dataLimite ? new Date(data.dataLimite + 'T12:00:00') : '');
  return { ok: true };
}

function getEmprestimos() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.EMPREST);
  if (!sheet) return [];

  const lancSheet = ss.getSheetByName(SHEET.LANC);
  const gastoCC = {};
  const pagoPorEmprestimo = {};
  if (lancSheet) {
    lancSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .forEach((r) => {
        // Crédito utilizado em projetos
        if (r[LANC_COL.TIPO] === 'Despesa' && r[LANC_COL.CENTRO]) {
          const cc = String(r[LANC_COL.CENTRO]);
          gastoCC[cc] = (gastoCC[cc] || 0) + Number(r[LANC_COL.VALOR] || 0);
        }
        // Amortizações pagas ao banco (obs começa com 🏦:EMPR_ID)
        const obs = String(r[LANC_COL.OBS] || '');
        if (obs.startsWith('🏦:')) {
          const empId = obs.replace('🏦:', '').trim();
          pagoPorEmprestimo[empId] = (pagoPorEmprestimo[empId] || 0) + Number(r[LANC_COL.VALOR] || 0);
        }
      });
  }

  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => {
        const id = String(r[0]);
        const valorTotal = Number(r[2] || 0);
        const ccsRaw = r[7]
          ? String(r[7])
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : null;
        const ccs = ccsRaw && ccsRaw.length ? ccsRaw : [id.replace('EMPR_', 'CC_')];
        const totalUsado = ccs.reduce((sum, cc) => sum + (gastoCC[cc] || 0), 0);
        const totalPago = pagoPorEmprestimo[id] || 0;
        return {
          id,
          credor: String(r[1] || ''),
          valorTotal,
          taxaMensal: Number(r[3] || 0),
          parcelasTotal: Number(r[4] || 0),
          dataInicio: toIso_(r[5]),
          contaVirtualNome: String(r[6] || ''),
          totalUsado,
          totalPago,
          saldoDevedor: Math.max(0, valorTotal - totalPago),
          centrosCusto: ccs,
        };
      })
  );
}

function saveEmprestimo(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET.EMPREST);
  if (!sheet) sheet = initEmprestimos(ss);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(data.id)) return { ok: false, msg: 'ID já existe' };
  }
  sheet.appendRow([
    String(data.id).toUpperCase().replace(/\s/g, '_'),
    data.credor,
    Number(data.valorTotal || 0),
    Number(data.taxaMensal || 0),
    Number(data.parcelasTotal || 0),
    data.dataInicio ? new Date(data.dataInicio + 'T12:00:00') : '',
    data.contaVirtualNome || '',
    data.centrosCusto || 'CC_ROTINA',
  ]);
  return { ok: true };
}

function editEmprestimo(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.EMPREST);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Empréstimo não encontrado' };
  if (data.credor !== undefined) sheet.getRange(rowNum, 2).setValue(data.credor);
  if (data.valorTotal !== undefined) sheet.getRange(rowNum, 3).setValue(Number(data.valorTotal));
  if (data.taxaMensal !== undefined) sheet.getRange(rowNum, 4).setValue(Number(data.taxaMensal));
  if (data.parcelasTotal !== undefined) sheet.getRange(rowNum, 5).setValue(Number(data.parcelasTotal));
  if (data.contaVirtualNome !== undefined) sheet.getRange(rowNum, 7).setValue(data.contaVirtualNome);
  if (data.centrosCusto !== undefined) sheet.getRange(rowNum, 8).setValue(data.centrosCusto);
  return { ok: true };
}

function deleteEmprestimo(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.EMPREST);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false };
  sheet.deleteRow(rowNum);
  return { ok: true };
}

function garantirEmprestimoApartamento_(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.EMPREST);
  if (!sheet) return;
  const ids = sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .map((r) => String(r[0]));
  if (!ids.includes('EMPR_CAIXA')) {
    sheet.appendRow([
      'EMPR_CAIXA',
      'Caixa Econômica',
      0,
      0,
      0,
      '',
      'Saldo Financiamento Caixa',
      'CC_ROTINA',
    ]);
  }
}

function getCotacoes() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.COTACOES);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => ({
        _id: String(r[0]),
        fornecedor: String(r[1] || ''),
        descricao: String(r[2] || ''),
        projetoId: String(r[3] || ''),
        categoria: String(r[4] || ''),
        valor: Number(r[5] || 0),
        status: String(r[6] || ''),
        vencedor: r[7] === true || r[7] === 'true',
        createdAt: toIso_(r[8]),
        grupo: String(r[9] || ''),
        arquivoUrl: String(r[10] || ''),
        arquivoId: String(r[11] || ''),
      }))
  );
}

function saveCotacao(cotData) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.COTACOES);
  if (!sheet) return { ok: false };
  const id = Utilities.getUuid();
  sheet.appendRow([
    id,
    cotData.fornecedor,
    cotData.descricao,
    cotData.projetoId,
    cotData.categoria,
    cotData.valor,
    cotData.status,
    cotData.vencedor,
    new Date(),
    cotData.grupo || '',
  ]);
  return { ok: true, _id: id };
}

function updateStatusCotacao(cotacaoId, projetoId, grupo, aprovarCotacaoId) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.COTACOES);
  if (!sheet) return { ok: false };
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    if (aprovarCotacaoId && r[3] === projetoId && r[9] === grupo) {
      if (r[0] === aprovarCotacaoId) {
        sheet.getRange(i + 1, 7).setValue('Aprovado');
        sheet.getRange(i + 1, 8).setValue(true);
      } else if (r[6] === 'Pendente') {
        sheet.getRange(i + 1, 7).setValue('Rejeitado');
        sheet.getRange(i + 1, 8).setValue(false);
      }
    } else if (!aprovarCotacaoId && r[0] === cotacaoId) {
      sheet.getRange(i + 1, 7).setValue('Rejeitado');
      sheet.getRange(i + 1, 8).setValue(false);
    }
  }
  return { ok: true };
}

// ── Google Drive: Anexos de Cotações ─────────────────────────────
/**
 * Obtém ou cria a pasta no Google Drive pelo nome.
 * @param {string} name - Nome da pasta no Drive.
 * @returns {GoogleAppsScript.Drive.Folder} Pasta encontrada ou criada.
 */
function getDriveFolder_(name) {
  try {
    const it = DriveApp.getFoldersByName(name);
    return it.hasNext() ? it.next() : DriveApp.createFolder(name);
  } catch {
    return DriveApp.createFolder(name);
  }
}

/**
 * Salva um arquivo anexo de cotação no Google Drive e vincula à planilha.
 * @param {string} cotId - ID da cotação.
 * @param {Object} fileData - Objeto contendo name, mimeType e o base64.
 * @returns {Object} Resposta estruturada {ok, url, fileId} ou {ok, msg}.
 */
function salvarAnexoCotacao(cotId, fileData) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.COTACOES);
  if (!sheet) return { ok: false, msg: 'Aba COTACOES não encontrada' };

  const folder = getDriveFolder_('Finanças Casal — Cotações');
  const b64 = fileData.base64.includes(',') ? fileData.base64.split(',')[1] : fileData.base64;

  const blob = Utilities.newBlob(
    Utilities.base64Decode(b64),
    fileData.mimeType || 'application/octet-stream',
    fileData.name
  );

  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);

  const url = file.getUrl();
  const fileId = file.getId();

  const data = sheet.getDataRange().getValues();
  // Busca a linha usando array methods ES6
  const rowIndex = data.findIndex((row) => String(row[0]) === String(cotId));

  if (rowIndex > 0) {
    sheet.getRange(rowIndex + 1, 11).setValue(url);
    sheet.getRange(rowIndex + 1, 12).setValue(fileId);
    return safe_({ ok: true, url, fileId });
  }

  return { ok: false, msg: `Cotação não encontrada: ${cotId}` };
}

function saveLancamento(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  let sheet = initLancamentos(ss);
  const tx = normalizeLancamentoInput_(data);
  const parcelas = Math.max(1, Math.min(48, parseInt(data.parcelas || 1)));

  // ── Caminho único (à vista ou 1x) ────────────────────────────────
  if (parcelas <= 1) {
    const id = Utilities.getUuid();
    const { vlrAfonso: vlrAf, vlrMariana: vlrMr } = calcularRateio_(tx.valor, tx.pctAfonso);
    const dt = tx.data;
    const isCredito =
      (tx.forma || '').toLowerCase().includes('crédito') ||
      (tx.forma || '').toLowerCase().includes('credito');
    const statusPag =
      tx.statusPagamento || (isCredito && tx.tipo === 'Despesa' ? 'A Pagar' : 'Pago');
    const dtPag = tx.dataPagamento || dt;
    sheet.appendRow([
      dt, tx.desc, tx.cat, tx.tipo, tx.resp, tx.forma, tx.valor, tx.conta, tx.obs || '',
      tx.mes || dt.getMonth() + 1, tx.ano || dt.getFullYear(),
      vlrAf, vlrMr, tx.centroCusto || '', tx.pctAfonso, tx.fornecedor || '', id, dtPag, statusPag,
    ]);
    return { ok: true, _id: id };
  }

  // ── Parcelamento: N lançamentos mensais ──────────────────────────
  // Cada parcela cai no mês seguinte ao anterior (1ª fatura = mês da compra + 1).
  // O valor da última parcela absorve o arredondamento para fechar o total.
  const baseDate = tx.data; // data da compra (mesmo para todas as parcelas)
  const vlrParcela = Number((tx.valor / parcelas).toFixed(2));

  // Se o usuário informou dataPagamento, usamos ela como base para avançar mês a mês.
  // Caso contrário, assumimos dia 20 do mês seguinte à compra (padrão fatura).
  const dtPagBase =
    tx.dataPagamento instanceof Date
      ? tx.dataPagamento
      : new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 20);

  const forma = `Crédito ${parcelas}x`;
  const ids = [];
  const rows = [];

  for (let i = 0; i < parcelas; i++) {
    const id = Utilities.getUuid();
    ids.push(id);

    const vlr =
      i < parcelas - 1
        ? vlrParcela
        : Number((tx.valor - vlrParcela * (parcelas - 1)).toFixed(2));
    const { vlrAfonso: vlrAf, vlrMariana: vlrMr } = calcularRateio_(vlr, tx.pctAfonso);

    // Mês de competência da parcela
    const instDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1 + i, 1);
    const instMes = instDate.getMonth() + 1;
    const instAno = instDate.getFullYear();

    // Vencimento da parcela (avança i meses a partir da base). Usa o último dia do mês
    // de destino quando a base cai num dia que não existe lá (ex: dia 31 → fevereiro),
    // senão o Date() do JS transborda pro mês seguinte e erra o vencimento mostrado.
    const dtPagAno = dtPagBase.getFullYear();
    const dtPagMesIdx = dtPagBase.getMonth() + i;
    const ultimoDiaMesDestino = new Date(dtPagAno, dtPagMesIdx + 1, 0).getDate();
    const dtPagInst = new Date(dtPagAno, dtPagMesIdx, Math.min(dtPagBase.getDate(), ultimoDiaMesDestino));

    rows.push([
      baseDate,
      `${tx.desc} [${i + 1}/${parcelas}]`,
      tx.cat,
      tx.tipo,
      tx.resp,
      forma,
      vlr,
      tx.conta,
      tx.obs || '',
      instMes,
      instAno,
      vlrAf,
      vlrMr,
      tx.centroCusto || '',
      tx.pctAfonso,
      tx.fornecedor || '',
      id,
      dtPagInst,
      'A Pagar',
    ]);
  }

  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);

  return { ok: true, count: parcelas, ids };
}

function getTarefas() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.TAREFAS);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => {
        let comentarios = [];
        try { comentarios = r[13] ? JSON.parse(String(r[13])) : []; } catch(e) {}
        return {
          _id: String(r[7] || ''),
          createdAt: toIso_(r[0]),
          titulo: String(r[1] || ''),
          projetoId: String(r[2] || ''),
          resp: String(r[3] || ''),
          prazo: r[4] instanceof Date ? toIso_(r[4]) : (r[4] ? String(r[4]) : ''),
          valorEstimado: Number(r[5] || 0),
          status: String(r[6] || 'Pendente'),
          faseCasamento: String(r[8] || 'Sem Fase'),
          prioridade: String(r[9] || 'Média'),
          descricao: String(r[10] || ''),
          dataConclusao: r[11] instanceof Date ? toIso_(r[11]) : '',
          aguardandoDe: String(r[12] || ''),
          comentarios,
        };
      })
  );
}

function saveTarefa(t) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET.TAREFAS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET.TAREFAS);
    sheet.getRange(1, 1, 1, 14).setValues([[
      'Data Cadastro', 'Título', 'Projeto ID', 'Responsável', 'Prazo',
      'Valor Estimado', 'Status', 'ID', 'Fase Casamento', 'Prioridade', 'Descrição', 'Data Conclusão',
      'Aguardando De', 'Comentários',
    ]]);
    sheet.getRange('A1:N1').setFontWeight('bold');
  }
  const id = Utilities.getUuid();
  sheet.appendRow([
    new Date(),
    t.titulo,
    t.projetoId,
    t.resp,
    t.prazo ? new Date(t.prazo) : '',
    Number(t.valorEstimado || 0),
    t.status || 'Pendente',
    id,
    t.faseCasamento || 'Sem Fase',
    t.prioridade || 'Média',
    t.descricao || '',
    '',
    t.aguardandoDe || '',
    '[]',
  ]);
  return { ok: true, _id: id };
}

function updateTarefaStatus(id, status, aguardandoDe) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const normalizedStatus = normalizeChoice_(
    status,
    ['Pendente', 'Em Andamento', 'Concluído', 'Aguardando'],
    'Status'
  );
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.TAREFAS);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 7, id);
  if (rowNum === -1) return { ok: false, msg: 'Tarefa não encontrada' };
  sheet.getRange(rowNum, 7).setValue(normalizedStatus);
  sheet.getRange(rowNum, 12).setValue(normalizedStatus === 'Concluído' ? new Date() : '');
  if (aguardandoDe !== undefined) sheet.getRange(rowNum, 13).setValue(aguardandoDe || '');
  return { ok: true };
}

function getConvidados() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.CONVIDADOS);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => ({
        _id: String(r[0]),
        nomeGrupo: String(r[1] || ''),
        lado: String(r[2] || ''),
        adultos: Number(r[3] || 0),
        criancas: Number(r[4] || 0),
        status: String(r[5] || ''),
      }))
  );
}

function saveConvidado(c) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET.CONVIDADOS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET.CONVIDADOS);
    sheet.appendRow(['ID', 'Nome Grupo', 'Lado', 'Adultos', 'Crianças', 'Status']);
  }
  const id = Utilities.getUuid();
  sheet.appendRow([id, c.nomeGrupo, c.lado, c.adultos, c.criancas, c.status || 'Pendente']);
  return { ok: true, _id: id };
}

function updateConvidadoStatus(id, status) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const normalizedStatus = normalizeChoice_(
    status,
    ['Pendente', 'Confirmado', 'Recusado'],
    'Status'
  );
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.CONVIDADOS);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Convidado não encontrado' };
  sheet.getRange(rowNum, 6).setValue(normalizedStatus);
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════
//  RECORRENTES — Compromissos Fixos Mensais
// ═══════════════════════════════════════════════════════════════

function initRecorrentes(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.RECORR);
  if (!s) s = ss.insertSheet(SHEET.RECORR);
  if (s.getLastRow() === 0) {
    s.getRange(1, 1, 1, 10).setValues([
      [
        'ID',
        'Descrição',
        'Categoria',
        'Valor (R$)',
        'Dia Vencimento',
        'Centro Custo',
        '% Afonso',
        'Forma Pagamento',
        'Conta',
        'Ativo',
      ],
    ]);
    const rows = [
      [
        Utilities.getUuid(),
        'Financiamento Apartamento',
        'Moradia - Financiamento',
        2800,
        10,
        'CC_ROTINA',
        50,
        'Débito Automático',
        'Itaú - Afonso',
        'Sim',
      ],
      [
        Utilities.getUuid(),
        'Condomínio',
        'Moradia - Condomínio',
        820,
        5,
        'CC_ROTINA',
        50,
        'Débito Automático',
        'Conta Conjunta',
        'Sim',
      ],
      [
        Utilities.getUuid(),
        'Luz',
        'Moradia - Luz',
        180,
        15,
        'CC_ROTINA',
        50,
        'Débito Automático',
        'Conta Conjunta',
        'Sim',
      ],
      [
        Utilities.getUuid(),
        'Água',
        'Moradia - Água',
        90,
        20,
        'CC_ROTINA',
        50,
        'Débito Automático',
        'Conta Conjunta',
        'Sim',
      ],
      [
        Utilities.getUuid(),
        'Internet/TV',
        'Moradia - Internet/TV',
        130,
        1,
        'CC_ROTINA',
        50,
        'Débito Automático',
        'Nubank - Afonso',
        'Sim',
      ],
    ];
    s.getRange(2, 1, rows.length, 10).setValues(rows);
    s.getRange('A1:J1').setFontWeight('bold');
  }
  return s;
}

function getRecorrentes() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.RECORR);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => ({
        _id: String(r[0]),
        descricao: String(r[1] || ''),
        categoria: String(r[2] || ''),
        valor: Number(r[3] || 0),
        diaVencimento: Number(r[4] || 1),
        centroCusto: String(r[5] || 'CC_ROTINA'),
        pctAfonso: Number(r[6] || 50),
        formaPagamento: String(r[7] || ''),
        conta: String(r[8] || ''),
        ativo: String(r[9] || 'Sim').toLowerCase() === 'sim',
      }))
  );
}

function getRecorrentesStatus(mes, ano) {
  requireAuthorized_(arguments[arguments.length - 1]);
  // Returns Set of recorrente IDs already launched this month (stored in obs as 🔄:ID)
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter(
        (r) =>
          r[LANC_COL.DATA] &&
          Number(r[LANC_COL.MES]) === Number(mes) &&
          Number(r[LANC_COL.ANO]) === Number(ano) &&
          String(r[LANC_COL.OBS]).startsWith('🔄:')
      )
      .map((r) => String(r[LANC_COL.OBS]).replace('🔄:', ''))
  );
}

function lancarRecorrente(recorrId, mes, ano) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const recSheet = ss.getSheetByName(SHEET.RECORR);
  if (!recSheet) return { ok: false, msg: 'Aba RECORRENTES não encontrada' };

  const rows = recSheet.getDataRange().getValues();
  let rec = null;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(recorrId)) {
      rec = {
        descricao: rows[i][1],
        categoria: rows[i][2],
        valor: Number(rows[i][3]),
        diaVencimento: Number(rows[i][4] || 1),
        centroCusto: rows[i][5] || 'CC_ROTINA',
        pctAfonso: Number(rows[i][6] || 50),
        formaPagamento: rows[i][7] || '',
        conta: rows[i][8] || '',
      };
      break;
    }
  }
  if (!rec) return { ok: false, msg: 'Recorrente não encontrado' };

  // Determina responsável a partir do pctAfonso configurado no recorrente
  const respRec = rec.pctAfonso >= 100 ? 'Afonso' : rec.pctAfonso <= 0 ? 'Mariana' : 'Casal';
  const dia = Math.min(rec.diaVencimento, new Date(ano, mes, 0).getDate());
  return saveLancamento({
    tipo: 'Despesa',
    resp: respRec,
    valor: rec.valor,
    desc: rec.descricao,
    cat: rec.categoria,
    data: `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`,
    forma: rec.formaPagamento,
    conta: rec.conta,
    obs: `🔄:${recorrId}`,
    centroCusto: rec.centroCusto,
    pctAfonso: rec.pctAfonso,
    fornecedor: '',
    mes,
    ano,
  });
}

function lancarTodosRecorrentes(mes, ano) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const recorrentes = getRecorrentes().filter((r) => r.ativo);
  const jaLancados = new Set(getRecorrentesStatus(mes, ano));
  let lancados = 0;
  let erros = [];

  recorrentes
    .filter((r) => !jaLancados.has(r._id))
    .forEach((r) => {
      try {
        const result = lancarRecorrente(r._id, mes, ano);
        if (result && result.ok) {
          lancados++;
        } else {
          erros.push(`Falha no item ${r.descricao}: ${result ? result.msg : 'Erro desconhecido'}`);
        }
      } catch (err) {
        erros.push(`Falha no item ${r.descricao}: ${err.message}`);
      }
    });

  if (erros.length > 0 && lancados === 0) {
    return { ok: false, msg: `Falha ao lançar:\n` + erros.join('\n') };
  } else if (erros.length > 0) {
    return { ok: true, lancados, msg: `Lançados com alguns erros:\n` + erros.join('\n') };
  }

  return { ok: true, lancados };
}

// ── Projetos: transações por projeto (A, C, D) ───────────────────
function getTransacoesProjeto(projetoId) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0] && String(r[13]) === projetoId)
      .map(mapRowToLancamento)
  );
}

// ── Cotações: editar (B) ─────────────────────────────────────────
function editCotacao(cotId, cotData) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.COTACOES);
  if (!sheet) return { ok: false, msg: 'Aba COTACOES não encontrada' };
  const rowNum = findRowById_(sheet, 0, cotId);
  if (rowNum === -1) return { ok: false, msg: 'Cotação não encontrada' };
  if (cotData.fornecedor !== undefined) sheet.getRange(rowNum, 2).setValue(cotData.fornecedor);
  if (cotData.descricao !== undefined) sheet.getRange(rowNum, 3).setValue(cotData.descricao);
  if (cotData.categoria !== undefined) sheet.getRange(rowNum, 5).setValue(cotData.categoria);
  if (cotData.valor !== undefined) sheet.getRange(rowNum, 6).setValue(Number(cotData.valor));
  if (cotData.grupo !== undefined) sheet.getRange(rowNum, 10).setValue(cotData.grupo);
  return { ok: true };
}

// ── Cotações: excluir (B) ────────────────────────────────────────
function deleteCotacao(cotId) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.COTACOES);
  if (!sheet) return { ok: false, msg: 'Aba COTACOES não encontrada' };
  const rowNum = findRowById_(sheet, 0, cotId);
  if (rowNum === -1) return { ok: false, msg: 'Cotação não encontrada' };
  sheet.deleteRow(rowNum);
  return { ok: true };
}

// ── Provisões / Lançamentos Futuros ─────────────────────────────
function initProvisoes_(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.PROVISOES);
  if (!s) {
    s = ss.insertSheet(SHEET.PROVISOES);
    s.getRange(1, 1, 1, 9).setValues([
      [
        'ID',
        'Descrição',
        'Valor',
        'Data Prevista',
        'CentroCusto',
        'Categoria',
        'Responsável',
        'Status',
        'Obs',
      ],
    ]);
    s.getRange('A1:I1').setFontWeight('bold');
  }
  return s;
}

function getProvisoes() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.PROVISOES);
  if (!sheet) return [];
  return safe_(
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => ({
        _id: String(r[0]),
        descricao: String(r[1] || ''),
        valor: Number(r[2] || 0),
        dataPrevista: toIso_(r[3]),
        centroCusto: String(r[4] || ''),
        categoria: String(r[5] || ''),
        resp: String(r[6] || 'Casal'),
        status: String(r[7] || 'Pendente'),
        obs: String(r[8] || ''),
      }))
  );
}

function saveProvisao(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = initProvisoes_(ss);
  const id = Utilities.getUuid();
  const dt = data.dataPrevista ? new Date(data.dataPrevista + 'T12:00:00') : '';
  sheet.appendRow([
    id,
    data.descricao,
    Number(data.valor || 0),
    dt,
    data.centroCusto || 'CC_ROTINA',
    data.categoria || '',
    data.resp || 'Casal',
    'Pendente',
    data.obs || '',
  ]);
  return { ok: true, _id: id };
}

function deleteProvisao(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.PROVISOES);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Não encontrado' };
  sheet.deleteRow(rowNum);
  return { ok: true };
}

function marcarProvisaoPaga(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.PROVISOES);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false };
  sheet.getRange(rowNum, 8).setValue('Pago');
  return { ok: true };
}

// ── Provisões: editar ────────────────────────────────────────────
function editProvisao(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.PROVISOES);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Provisão não encontrada' };
  if (data.descricao !== undefined) sheet.getRange(rowNum, 2).setValue(data.descricao);
  if (data.valor !== undefined) sheet.getRange(rowNum, 3).setValue(Number(data.valor || 0));
  if (data.dataPrevista !== undefined)
    sheet.getRange(rowNum, 4).setValue(data.dataPrevista ? new Date(data.dataPrevista + 'T12:00:00') : '');
  if (data.centroCusto !== undefined) sheet.getRange(rowNum, 5).setValue(data.centroCusto);
  if (data.categoria !== undefined) sheet.getRange(rowNum, 6).setValue(data.categoria);
  if (data.resp !== undefined) sheet.getRange(rowNum, 7).setValue(data.resp);
  if (data.obs !== undefined) sheet.getRange(rowNum, 9).setValue(data.obs);
  return { ok: true };
}

// ── Lançamentos: editar / excluir ────────────────────────────────
function editLancamento(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return { ok: false, msg: 'Aba LANCAMENTOS não encontrada' };
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][16]) === String(id)) {
      const tx = normalizeLancamentoInput_(data, {
        data: rows[i][0],
        desc: String(rows[i][1] || ''),
        cat: String(rows[i][2] || ''),
        tipo: String(rows[i][3] || 'Despesa'),
        resp: String(rows[i][4] || 'Casal'),
        forma: String(rows[i][5] || ''),
        valor: Number(rows[i][6] || 0),
        conta: String(rows[i][7] || ''),
        obs: String(rows[i][8] || ''),
        mes: Number(rows[i][9] || 0),
        ano: Number(rows[i][10] || 0),
        centroCusto: String(rows[i][13] || ''),
        pctAfonso: rows[i][14] !== '' ? Number(rows[i][14]) : undefined,
        fornecedor: String(rows[i][15] || ''),
        dataPagamento: rows[i][17] || '',
        statusPagamento: String(rows[i][18] || 'Pago'),
      });
      const { vlrAfonso: vlrAf, vlrMariana: vlrMr } = calcularRateio_(tx.valor, tx.pctAfonso);
      // Write all 19 columns in a single batch call to minimise Sheet API round-trips.
      const updated = [
        tx.data,
        tx.desc,
        tx.cat,
        tx.tipo,
        tx.resp,
        tx.forma,
        tx.valor,
        tx.conta,
        tx.obs,
        tx.mes,
        tx.ano,
        vlrAf,
        vlrMr,
        tx.centroCusto,
        tx.pctAfonso,
        tx.fornecedor,
        rows[i][16], // FirestoreID — never changed on edit
        tx.dataPagamento || '',
        tx.statusPagamento,
      ];
      sheet.getRange(i + 1, 1, 1, 19).setValues([updated]);
      return { ok: true };
    }
  }
  return { ok: false, msg: 'Lançamento não encontrado' };
}

function deleteLancamento(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return { ok: false, msg: 'Aba LANCAMENTOS não encontrada' };
  const rowNum = findRowById_(sheet, LANC_COL.FID, id);
  if (rowNum === -1) return { ok: false, msg: 'Lançamento não encontrado' };
  sheet.deleteRow(rowNum);
  return { ok: true };
}

function marcarPago(id, dataPagamento) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, LANC_COL.FID, id);
  if (rowNum === -1) return { ok: false, msg: 'Lançamento não encontrado' };
  const dt = dataPagamento ? normalizeDateValue_(dataPagamento, 'Data de pagamento') : new Date();
  sheet.getRange(rowNum, LANC_COL.DT_PAG + 1).setValue(dt);
  sheet.getRange(rowNum, LANC_COL.STATUS_PAG + 1).setValue('Pago');
  return { ok: true };
}

// ── Tarefas: editar / excluir / comentar ────────────────────────
function editTarefa(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.TAREFAS);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 7, id);
  if (rowNum === -1) return { ok: false, msg: 'Tarefa não encontrada' };
  if (data.titulo !== undefined) sheet.getRange(rowNum, 2).setValue(data.titulo);
  if (data.projetoId !== undefined) sheet.getRange(rowNum, 3).setValue(data.projetoId);
  if (data.resp !== undefined) sheet.getRange(rowNum, 4).setValue(data.resp);
  if (data.prazo !== undefined) sheet.getRange(rowNum, 5).setValue(data.prazo ? new Date(data.prazo) : '');
  if (data.valorEstimado !== undefined) sheet.getRange(rowNum, 6).setValue(Number(data.valorEstimado || 0));
  if (data.faseCasamento !== undefined) sheet.getRange(rowNum, 9).setValue(data.faseCasamento);
  if (data.prioridade !== undefined) sheet.getRange(rowNum, 10).setValue(data.prioridade);
  if (data.descricao !== undefined) sheet.getRange(rowNum, 11).setValue(data.descricao);
  if (data.aguardandoDe !== undefined) sheet.getRange(rowNum, 13).setValue(data.aguardandoDe || '');
  return { ok: true };
}

function addComentarioTarefa(id, texto, autor) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const text = String(texto || '').trim();
  if (!text) return { ok: false, msg: 'Comentário vazio' };
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.TAREFAS);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 7, id);
  if (rowNum === -1) return { ok: false, msg: 'Tarefa não encontrada' };
  const cell = sheet.getRange(rowNum, 14);
  let comentarios = [];
  try { comentarios = JSON.parse(cell.getValue() || '[]'); } catch(e) {}
  comentarios.push({ ts: new Date().toISOString(), autor: String(autor || 'Casal'), texto: text });
  cell.setValue(JSON.stringify(comentarios));
  return { ok: true, comentarios };
}

function deleteTarefa(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.TAREFAS);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 7, id);
  if (rowNum === -1) return { ok: false, msg: 'Tarefa não encontrada' };
  sheet.deleteRow(rowNum);
  return { ok: true };
}

// ── Convidados: editar / excluir ─────────────────────────────────
function editConvidado(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.CONVIDADOS);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Convidado não encontrado' };
  if (data.nomeGrupo !== undefined) sheet.getRange(rowNum, 2).setValue(data.nomeGrupo);
  if (data.lado !== undefined) sheet.getRange(rowNum, 3).setValue(data.lado);
  if (data.adultos !== undefined) sheet.getRange(rowNum, 4).setValue(Number(data.adultos || 0));
  if (data.criancas !== undefined) sheet.getRange(rowNum, 5).setValue(Number(data.criancas || 0));
  return { ok: true };
}

function deleteConvidado(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.CONVIDADOS);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Convidado não encontrado' };
  sheet.deleteRow(rowNum);
  return { ok: true };
}

// ── Recorrentes: criar / editar / excluir ────────────────────────
function saveRecorrente(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = initRecorrentes(ss);
  const id = Utilities.getUuid();
  s.appendRow([
    id,
    data.descricao,
    data.categoria || '',
    Number(data.valor || 0),
    Number(data.diaVencimento || 1),
    data.centroCusto || 'CC_ROTINA',
    Number(data.pctAfonso !== undefined ? data.pctAfonso : 50),
    data.formaPagamento || '',
    data.conta || '',
    data.ativo === false ? 'Não' : 'Sim',
  ]);
  return { ok: true, _id: id };
}

function editRecorrente(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.RECORR);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Recorrente não encontrado' };
  if (data.descricao !== undefined) sheet.getRange(rowNum, 2).setValue(data.descricao);
  if (data.categoria !== undefined) sheet.getRange(rowNum, 3).setValue(data.categoria);
  if (data.valor !== undefined) sheet.getRange(rowNum, 4).setValue(Number(data.valor || 0));
  if (data.diaVencimento !== undefined) sheet.getRange(rowNum, 5).setValue(Number(data.diaVencimento || 1));
  if (data.centroCusto !== undefined) sheet.getRange(rowNum, 6).setValue(data.centroCusto);
  if (data.pctAfonso !== undefined) sheet.getRange(rowNum, 7).setValue(Number(data.pctAfonso || 50));
  if (data.formaPagamento !== undefined) sheet.getRange(rowNum, 8).setValue(data.formaPagamento);
  if (data.conta !== undefined) sheet.getRange(rowNum, 9).setValue(data.conta);
  if (data.ativo !== undefined) sheet.getRange(rowNum, 10).setValue(data.ativo ? 'Sim' : 'Não');
  return { ok: true };
}

function deleteRecorrente(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.RECORR);
  if (!sheet) return { ok: false };
  const rowNum = findRowById_(sheet, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Recorrente não encontrado' };
  sheet.deleteRow(rowNum);
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════
//  METAS DO CASAL
// ═══════════════════════════════════════════════════════════════

function initMetas_(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.METAS);
  if (!s) {
    s = ss.insertSheet(SHEET.METAS);
    s.getRange(1, 1, 1, 8).setValues([
      ['ID', 'Título', 'Ícone', 'Valor Alvo', 'Valor Atual', 'Data Alvo', 'Categoria', 'Obs'],
    ]);
    s.getRange('A1:H1').setFontWeight('bold');
  }
  return s;
}

function getMetas() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.METAS);
  if (!s) return [];
  return safe_(
    s
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => ({
        _id: String(r[0]),
        titulo: String(r[1] || ''),
        icone: String(r[2] || '🎯'),
        valorAlvo: Number(r[3] || 0),
        valorAtual: Number(r[4] || 0),
        dataAlvo: toIso_(r[5] || ''),
        categoria: String(r[6] || ''),
        obs: String(r[7] || ''),
      }))
  );
}

function saveMeta(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const s = initMetas_(ss);
  const id = Utilities.getUuid();
  s.appendRow([
    id,
    data.titulo,
    data.icone || '🎯',
    Number(data.valorAlvo || 0),
    Number(data.valorAtual || 0),
    data.dataAlvo ? new Date(data.dataAlvo + 'T12:00:00') : '',
    data.categoria || '',
    data.obs || '',
  ]);
  return { ok: true, _id: id };
}

function updateMeta(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.METAS);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Meta não encontrada' };
  if (data.titulo !== undefined) s.getRange(rowNum, 2).setValue(data.titulo);
  if (data.icone !== undefined) s.getRange(rowNum, 3).setValue(data.icone);
  if (data.valorAlvo !== undefined) s.getRange(rowNum, 4).setValue(Number(data.valorAlvo || 0));
  if (data.valorAtual !== undefined) s.getRange(rowNum, 5).setValue(Number(data.valorAtual || 0));
  if (data.dataAlvo !== undefined)
    s.getRange(rowNum, 6).setValue(data.dataAlvo ? new Date(data.dataAlvo + 'T12:00:00') : '');
  if (data.categoria !== undefined) s.getRange(rowNum, 7).setValue(data.categoria);
  if (data.obs !== undefined) s.getRange(rowNum, 8).setValue(data.obs);
  return { ok: true };
}

function deleteMeta(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.METAS);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false };
  s.deleteRow(rowNum);
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════
//  ORÇAMENTO VS REALIZADO
// ═══════════════════════════════════════════════════════════════

function getOrcamentoVsRealizado(mes, ano) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const orcSheet = ss.getSheetByName(SHEET.ORC);
  const lancSheet = ss.getSheetByName(SHEET.LANC);
  const orcMap = {};
  if (orcSheet) {
    orcSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0] && r[1])
      .forEach((r) => {
        orcMap[String(r[0])] = Number(r[1] || 0);
      });
  }
  const realMap = {};
  if (lancSheet) {
    lancSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter(
        (r) =>
          r[LANC_COL.DATA] &&
          r[LANC_COL.TIPO] === 'Despesa' &&
          Number(r[LANC_COL.MES]) === Number(mes) &&
          Number(r[LANC_COL.ANO]) === Number(ano)
      )
      .forEach((r) => {
        const cat = String(r[LANC_COL.CAT] || 'Outros');
        realMap[cat] = (realMap[cat] || 0) + Number(r[LANC_COL.VALOR] || 0);
      });
  }
  const allCats = new Set([...Object.keys(orcMap), ...Object.keys(realMap)]);
  const rows = [...allCats]
    .map((cat) => ({
      cat,
      orcado: orcMap[cat] || 0,
      realizado: realMap[cat] || 0,
    }))
    .sort((a, b) => (b.orcado || 0) - (a.orcado || 0));
  return safe_({
    rows,
    mes,
    ano,
    totalOrcado: rows.reduce((s, r) => s + r.orcado, 0),
    totalRealizado: rows.reduce((s, r) => s + r.realizado, 0),
  });
}

function salvarOrcamento(rows) {
  requireAuthorized_(arguments[arguments.length - 1]);
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('Nenhuma linha enviada.');
  const data = rows
    .filter((r) => r.cat)
    .map((r) => [String(r.cat).trim(), Number(Number(r.orcado || 0).toFixed(2))]);
  if (data.length === 0) throw new Error('Nenhuma categoria válida enviada.');
  acquireLock_();
  const ss = getSpreadsheet();
  let s = ss.getSheetByName(SHEET.ORC);
  if (!s) s = ss.insertSheet(SHEET.ORC);
  s.clearContents();
  s.getRange(1, 1, 1, 2).setValues([['CATEGORIA', 'ORÇADO (R$)']]);
  s.getRange(2, 1, data.length, 2).setValues(data);
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════
//  CALENDÁRIO FINANCEIRO
// ═══════════════════════════════════════════════════════════════

function getCalendarioFinanceiro(meses) {
  requireAuthorized_(arguments[arguments.length - 1]);
  meses = Math.min(meses || 3, 6);
  const ss = getSpreadsheet();
  const now = new Date();
  const items = [];
  const provSheet = ss.getSheetByName(SHEET.PROVISOES);
  if (provSheet) {
    const limiteCalendario = new Date(now.getFullYear(), now.getMonth() + meses, 1);
    provSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => {
        if (!r[0] || r[7] !== 'Pendente' || !r[3]) return false;
        const dtProv = new Date(r[3]);
        return dtProv >= now && dtProv < limiteCalendario;
      })
      .forEach((r) => {
        items.push({
          tipo: 'provisao',
          data: toIso_(r[3]),
          dataTs: new Date(r[3]).getTime(),
          descricao: String(r[1] || ''),
          valor: Number(r[2] || 0),
          centroCusto: String(r[4] || ''),
          categoria: String(r[5] || ''),
          _id: String(r[0]),
        });
      });
  }
  const recSheet = ss.getSheetByName(SHEET.RECORR);
  if (recSheet) {
    const recs = recSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0] && String(r[9] || 'Sim').toLowerCase() === 'sim');
    for (let m = 0; m < meses; m++) {
      const d = new Date(now.getFullYear(), now.getMonth() + m, 1);
      recs.forEach((r) => {
        const dia = Number(r[4] || 1);
        const dt = new Date(
          d.getFullYear(),
          d.getMonth(),
          Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())
        );
        if (dt >= now) {
          items.push({
            tipo: 'recorrente',
            data: toIso_(dt),
            dataTs: dt.getTime(),
            descricao: String(r[1] || ''),
            valor: Number(r[3] || 0),
            centroCusto: String(r[5] || 'CC_ROTINA'),
            categoria: String(r[2] || ''),
            _id: String(r[0]),
          });
        }
      });
    }
  }
  // Só gera parcelas futuras para empréstimos com saldo devedor real (evita mostrar
  // parcelas de empréstimos já quitados para sempre no calendário).
  getEmprestimos()
    .filter((e) => e.valorTotal > 0 && e.taxaMensal > 0 && e.parcelasTotal > 0 && e.saldoDevedor > 0.01)
    .forEach((e) => {
      const vt = e.valorTotal,
        taxa = e.taxaMensal / 100,
        parc = e.parcelasTotal;
      const pm = (vt * taxa) / (1 - Math.pow(1 + taxa, -parc));
      for (let m = 0; m < meses; m++) {
        const dt = new Date(now.getFullYear(), now.getMonth() + m, 10);
        if (dt >= now) {
          items.push({
            tipo: 'emprestimo',
            data: toIso_(dt),
            dataTs: dt.getTime(),
            descricao: `Parcela — ${e.credor || e.id}`,
            valor: pm,
            centroCusto: 'CC_ROTINA',
            categoria: 'Empréstimo - Amortização',
            _id: e.id,
          });
        }
      }
    });
  items.sort((a, b) => a.dataTs - b.dataTs);
  return safe_(items);
}

// ═══════════════════════════════════════════════════════════════
//  TENDÊNCIAS — comparações e evolução ao longo do tempo
// ═══════════════════════════════════════════════════════════════

/**
 * Série mensal de despesas (total + top 5 categorias), evolução do saldo de equidade,
 * e comparação do mês atual contra a média dos meses anteriores da janela.
 * @param {number} meses - Tamanho da janela (3 a 24, padrão 6).
 * @returns {Object} { periodos, topCategorias, mesAtual, mediaAnterior, variacaoPct }
 */
function getTendencias(meses) {
  requireAuthorized_(arguments[arguments.length - 1]);
  meses = Math.min(Math.max(meses || 6, 3), 24);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  const now = new Date();

  const periodos = [];
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    periodos.push({
      mes: d.getMonth() + 1,
      ano: d.getFullYear(),
      label: MONTH_SHORT[d.getMonth()] + '/' + String(d.getFullYear()).slice(2),
    });
  }
  const chave = (mes, ano) => ano + '-' + mes;
  const porPeriodo = {};
  periodos.forEach((p) => (porPeriodo[chave(p.mes, p.ano)] = { despesaTotal: 0, byCat: {}, equidadeDelta: 0 }));
  const inicioJanela = new Date(periodos[0].ano, periodos[0].mes - 1, 1);

  let saldoAcumulado = 0;
  if (sheet) {
    sheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[LANC_COL.DATA] && r[LANC_COL.TIPO] === 'Despesa')
      .forEach((r) => {
        const mes = Number(r[LANC_COL.MES]);
        const ano = Number(r[LANC_COL.ANO]);
        const valor = Number(r[LANC_COL.VALOR] || 0);
        const k = chave(mes, ano);
        const dataTx = new Date(ano, mes - 1, 1);

        if (porPeriodo[k]) {
          porPeriodo[k].despesaTotal += valor;
          const catGrupo = String(r[LANC_COL.CAT] || 'Outros').split(' - ')[0];
          porPeriodo[k].byCat[catGrupo] = (porPeriodo[k].byCat[catGrupo] || 0) + valor;
        }

        if (String(r[LANC_COL.STATUS_PAG] || 'Pago') === 'Pago') {
          const resp = String(r[LANC_COL.RESP] || '');
          const delta =
            resp === 'Afonso' ? Number(r[LANC_COL.VLR_MR] || 0) : resp === 'Mariana' ? -Number(r[LANC_COL.VLR_AF] || 0) : 0;
          if (dataTx < inicioJanela) saldoAcumulado += delta;
          else if (porPeriodo[k]) porPeriodo[k].equidadeDelta += delta;
        }
      });
  }
  getAcertos().forEach((a) => {
    const delta = a.de === 'Mariana' && a.para === 'Afonso' ? -a.valor : a.de === 'Afonso' && a.para === 'Mariana' ? a.valor : 0;
    const d = new Date(a.data);
    const k = chave(d.getMonth() + 1, d.getFullYear());
    if (d < inicioJanela) saldoAcumulado += delta;
    else if (porPeriodo[k]) porPeriodo[k].equidadeDelta += delta;
  });

  const totalPorCat = {};
  Object.values(porPeriodo).forEach((p) => {
    Object.entries(p.byCat).forEach(([cat, v]) => (totalPorCat[cat] = (totalPorCat[cat] || 0) + v));
  });
  const topCats = Object.entries(totalPorCat)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map((e) => e[0]);

  let running = saldoAcumulado;
  const series = periodos.map((p) => {
    const d = porPeriodo[chave(p.mes, p.ano)];
    running += d.equidadeDelta;
    const item = { label: p.label, mes: p.mes, ano: p.ano, total: d.despesaTotal, saldoEquidade: running };
    topCats.forEach((cat) => (item[cat] = d.byCat[cat] || 0));
    return item;
  });

  const atual = series[series.length - 1];
  const anteriores = series.slice(0, -1);
  const mediaAnterior = anteriores.length ? anteriores.reduce((s, p) => s + p.total, 0) / anteriores.length : 0;

  return safe_({
    periodos: series,
    topCategorias: topCats,
    mesAtual: { label: atual.label, total: atual.total },
    mediaAnterior,
    variacaoPct: mediaAnterior > 0 ? ((atual.total - mediaAnterior) / mediaAnterior) * 100 : 0,
  });
}

// ═══════════════════════════════════════════════════════════════
//  FASES DA REFORMA
// ═══════════════════════════════════════════════════════════════

function initFasesReforma_(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.FASES);
  if (!s) {
    s = ss.insertSheet(SHEET.FASES);
    s.getRange(1, 1, 1, 10).setValues([
      [
        'ID',
        'Nome',
        'Ordem',
        'Orcado',
        'GastoReal',
        'PctFisicoAlvo',
        'PctFisicoAtual',
        'Status',
        'DataInicio',
        'DataFim',
      ],
    ]);
    s.getRange('A1:J1').setFontWeight('bold');
    const fases = [
      [Utilities.getUuid(), 'Demolição e Preparação', 1, 5000, 0, 100, 0, 'Planejada', '', ''],
      [Utilities.getUuid(), 'Elétrica e Hidráulica', 2, 25000, 0, 100, 0, 'Planejada', '', ''],
      [Utilities.getUuid(), 'Alvenaria e Revestimentos', 3, 40000, 0, 100, 0, 'Planejada', '', ''],
      [Utilities.getUuid(), 'Piso e Acabamentos', 4, 35000, 0, 100, 0, 'Planejada', '', ''],
      [Utilities.getUuid(), 'Marcenaria e Móveis', 5, 30000, 0, 100, 0, 'Planejada', '', ''],
      [Utilities.getUuid(), 'Pintura', 6, 8000, 0, 100, 0, 'Planejada', '', ''],
      [Utilities.getUuid(), 'Limpeza e Entrega', 7, 2000, 0, 100, 0, 'Planejada', '', ''],
    ];
    s.getRange(2, 1, fases.length, 10).setValues(fases);
  }
  return s;
}

function getFasesReforma() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  let s = ss.getSheetByName(SHEET.FASES);
  if (!s) s = initFasesReforma_(ss);
  return safe_(
    s
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .sort((a, b) => Number(a[2] || 0) - Number(b[2] || 0))
      .map((r) => ({
        _id: String(r[0]),
        nome: String(r[1] || ''),
        ordem: Number(r[2] || 0),
        orcado: Number(r[3] || 0),
        gastoReal: Number(r[4] || 0),
        pctFisicoAlvo: Number(r[5] || 100),
        pctFisicoAtual: Number(r[6] || 0),
        status: String(r[7] || 'Planejada'),
        dataInicio: toIso_(r[8] || ''),
        dataFim: toIso_(r[9] || ''),
      }))
  );
}

/**
 * Adiciona uma nova fase à reforma (a lista inicial é só sugestão — obras reais mudam de escopo).
 * @param {{nome: string, orcado?: number}} data
 * @returns {{ok: boolean, _id?: string}}
 */
function saveFaseReforma(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = initFasesReforma_(ss);
  const rows = s.getDataRange().getValues().slice(1).filter((r) => r[0]);
  const maxOrdem = rows.reduce((m, r) => Math.max(m, Number(r[2] || 0)), 0);
  const id = Utilities.getUuid();
  s.appendRow([
    id,
    data.nome,
    maxOrdem + 1,
    Number(data.orcado || 0),
    0,
    100,
    0,
    'Planejada',
    '',
    '',
  ]);
  return { ok: true, _id: id };
}

function deleteFaseReforma(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.FASES);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Fase não encontrada' };
  s.deleteRow(rowNum);
  return { ok: true };
}

function updateFaseReforma(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.FASES);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false, msg: 'Fase não encontrada' };
  if (data.nome !== undefined) s.getRange(rowNum, 2).setValue(data.nome);
  if (data.orcado !== undefined) s.getRange(rowNum, 4).setValue(Number(data.orcado || 0));
  if (data.gastoReal !== undefined) s.getRange(rowNum, 5).setValue(Number(data.gastoReal || 0));
  if (data.pctFisicoAtual !== undefined) s.getRange(rowNum, 7).setValue(Number(data.pctFisicoAtual || 0));
  if (data.status !== undefined) s.getRange(rowNum, 8).setValue(data.status);
  if (data.dataInicio !== undefined)
    s.getRange(rowNum, 9).setValue(data.dataInicio ? new Date(data.dataInicio + 'T12:00:00') : '');
  if (data.dataFim !== undefined)
    s.getRange(rowNum, 10).setValue(data.dataFim ? new Date(data.dataFim + 'T12:00:00') : '');
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════
//  LUA DE MEL — CHECKLIST & ROTEIRO
// ═══════════════════════════════════════════════════════════════

function initLuaDeMelItens_(ss) {
  requireAuthorized_(arguments[arguments.length - 1]);
  ss = ss || getSpreadsheet();
  let s = ss.getSheetByName(SHEET.LUADEMEL);
  if (!s) {
    s = ss.insertSheet(SHEET.LUADEMEL);
    s.getRange(1, 1, 1, 8).setValues([
      ['ID', 'Tipo', 'Descrição', 'Status', 'Valor', 'Data', 'Categoria', 'Obs'],
    ]);
    s.getRange('A1:H1').setFontWeight('bold');
    const itens = [
      [Utilities.getUuid(), 'doc', 'Passaporte Afonso', 'Pendente', 0, '', 'Documentação', ''],
      [Utilities.getUuid(), 'doc', 'Passaporte Mariana', 'Pendente', 0, '', 'Documentação', ''],
      [Utilities.getUuid(), 'doc', 'Seguro Viagem', 'Pendente', 0, '', 'Documentação', ''],
      [Utilities.getUuid(), 'checklist', 'Passagens Aéreas', 'Pendente', 0, '', 'Transporte', ''],
      [Utilities.getUuid(), 'checklist', 'Hospedagem', 'Pendente', 0, '', 'Hospedagem', ''],
      [Utilities.getUuid(), 'checklist', 'Passeios / Tour', 'Pendente', 0, '', 'Lazer', ''],
      [Utilities.getUuid(), 'checklist', 'Câmbio / Dinheiro', 'Pendente', 0, '', 'Finanças', ''],
      [
        Utilities.getUuid(),
        'checklist',
        'Chip Internacional',
        'Pendente',
        0,
        '',
        'Comunicação',
        '',
      ],
    ];
    s.getRange(2, 1, itens.length, 8).setValues(itens);
  }
  return s;
}

function getLuaDeMelItens() {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  let s = ss.getSheetByName(SHEET.LUADEMEL);
  if (!s) s = initLuaDeMelItens_(ss);
  return safe_(
    s
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[0])
      .map((r) => ({
        _id: String(r[0]),
        tipo: String(r[1] || 'checklist'),
        descricao: String(r[2] || ''),
        status: String(r[3] || 'Pendente'),
        valor: Number(r[4] || 0),
        data: toIso_(r[5] || ''),
        categoria: String(r[6] || ''),
        obs: String(r[7] || ''),
      }))
  );
}

function saveLuaDeMelItem(data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const s = initLuaDeMelItens_(ss);
  const id = Utilities.getUuid();
  s.appendRow([
    id,
    data.tipo || 'checklist',
    data.descricao,
    data.status || 'Pendente',
    Number(data.valor || 0),
    data.data ? new Date(data.data + 'T12:00:00') : '',
    data.categoria || '',
    data.obs || '',
  ]);
  return { ok: true, _id: id };
}

function updateLuaDeMelItem(id, data) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.LUADEMEL);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false };
  if (data.tipo !== undefined) s.getRange(rowNum, 2).setValue(data.tipo);
  if (data.descricao !== undefined) s.getRange(rowNum, 3).setValue(data.descricao);
  if (data.status !== undefined) s.getRange(rowNum, 4).setValue(data.status);
  if (data.valor !== undefined) s.getRange(rowNum, 5).setValue(Number(data.valor || 0));
  if (data.data !== undefined)
    s.getRange(rowNum, 6).setValue(data.data ? new Date(data.data + 'T12:00:00') : '');
  if (data.categoria !== undefined) s.getRange(rowNum, 7).setValue(data.categoria);
  if (data.obs !== undefined) s.getRange(rowNum, 8).setValue(data.obs);
  return { ok: true };
}

function deleteLuaDeMelItem(id) {
  requireAuthorized_(arguments[arguments.length - 1]);
  acquireLock_();
  const ss = getSpreadsheet();
  const s = ss.getSheetByName(SHEET.LUADEMEL);
  if (!s) return { ok: false };
  const rowNum = findRowById_(s, 0, id);
  if (rowNum === -1) return { ok: false };
  s.deleteRow(rowNum);
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════
//  PROJEÇÃO DE QUITAÇÃO DE EMPRÉSTIMO
// ═══════════════════════════════════════════════════════════════

function getProjecaoEmprestimo(empId) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.EMPREST);
  if (!sheet) return null;
  const row = sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .find((r) => String(r[0]) === String(empId));
  if (!row) return null;
  const valorTotal = Number(row[2] || 0);
  const taxaMensalPct = Number(row[3] || 0);
  const parcelasTotal = Number(row[4] || 0);
  const taxaMensal = taxaMensalPct / 100;
  const lancSheet = ss.getSheetByName(SHEET.LANC);
  let totalPago = 0;
  if (lancSheet) {
    lancSheet
      .getDataRange()
      .getValues()
      .slice(1)
      .filter((r) => r[LANC_COL.DATA] && String(r[LANC_COL.OBS] || '').startsWith('🏦:' + empId))
      .forEach((r) => {
        totalPago += Number(r[LANC_COL.VALOR] || 0);
      });
  }
  const saldoAtual = Math.max(0, valorTotal - totalPago);
  if (taxaMensal <= 0 || parcelasTotal <= 0 || valorTotal <= 0) {
    return safe_({
      empId,
      credor: String(row[1] || ''),
      valorTotal,
      totalPago,
      saldoDevedor: saldoAtual,
      projecao: [],
      parcelaMensal: 0,
    });
  }
  const parcelaMensal = (valorTotal * taxaMensal) / (1 - Math.pow(1 + taxaMensal, -parcelasTotal));
  let saldo = saldoAtual;
  const hoje = new Date();
  const projecao = [];
  for (let i = 0; i < Math.min(parcelasTotal, 480) && saldo > 0.01; i++) {
    const dt = new Date(hoje.getFullYear(), hoje.getMonth() + i, 10);
    const juros = saldo * taxaMensal;
    const amort = Math.min(parcelaMensal - juros, saldo);
    saldo = Math.max(0, saldo - amort);
    projecao.push({
      parcela: i + 1,
      data: toIso_(dt),
      parcelaMensal,
      juros,
      amortizacao: amort,
      saldoApos: saldo,
    });
  }
  const totalJuros = projecao.reduce((s, p) => s + p.juros, 0);
  return safe_({
    empId,
    credor: String(row[1] || ''),
    valorTotal,
    totalPago,
    saldoDevedor: saldoAtual,
    parcelaMensal,
    taxaMensalPct,
    parcelasRestantes: projecao.length,
    dataQuitacao: projecao.length ? projecao[projecao.length - 1].data : null,
    totalJuros,
    projecao: projecao.slice(0, 24),
  });
}

// ═══════════════════════════════════════════════════════════════
//  RELATÓRIO ANUAL IN-APP
// ═══════════════════════════════════════════════════════════════

function getRelatorioAnual(ano) {
  requireAuthorized_(arguments[arguments.length - 1]);
  const ss = getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET.LANC);
  if (!sheet)
    return safe_({ byMes: [], byCat: {}, byProjeto: {}, totalDespesa: 0, totalReceita: 0 });
  const byMes = {},
    byCat = {},
    byProjeto = {};
  sheet
    .getDataRange()
    .getValues()
    .slice(1)
    .filter((r) => r[LANC_COL.DATA] && Number(r[LANC_COL.ANO]) === Number(ano))
    .forEach((r) => {
      const mes = Number(r[LANC_COL.MES] || 0);
      const tipo = String(r[LANC_COL.TIPO] || '');
      const val = Number(r[LANC_COL.VALOR] || 0);
      const cat = String(r[LANC_COL.CAT] || 'Outros').split(' - ')[0];
      const proj = String(r[LANC_COL.CENTRO] || 'CC_ROTINA');
      if (!byMes[mes]) byMes[mes] = { receita: 0, despesa: 0 };
      if (tipo === 'Receita') byMes[mes].receita += val;
      if (tipo === 'Despesa') {
        byMes[mes].despesa += val;
        byCat[cat] = (byCat[cat] || 0) + val;
        byProjeto[proj] = (byProjeto[proj] || 0) + val;
      }
    });
  const byMesArr = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    mesNome: MONTH_SHORT[i],
    receita: (byMes[i + 1] || {}).receita || 0,
    despesa: (byMes[i + 1] || {}).despesa || 0,
  }));
  return safe_({
    byMes: byMesArr,
    byCat,
    byProjeto,
    totalDespesa: Object.values(byCat).reduce((a, b) => a + b, 0),
    totalReceita: Object.values(byMes).reduce((s, m) => s + (m.receita || 0), 0),
  });
}

// ── Exports para testes (Jest) ────────────────────────────────────
// `module` não existe no runtime do Apps Script — este bloco nunca roda lá,
// só quando o arquivo é importado via require() nos testes Node.
// eslint-disable-next-line no-undef
if (typeof module !== 'undefined' && module.exports) {
  // eslint-disable-next-line no-undef
  module.exports = { calcularRateio_, defaultPercentForResp_ };
}
